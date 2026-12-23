"""Optional synthetic Auth test. Only run through run-local.sh, never on a linked database."""

import contextlib
import http.client
import json
import os
from pathlib import Path
import re
import secrets
import socket
import subprocess
import time
from urllib.parse import quote


def run(*args, data=None):
    result = subprocess.run(args, input=data, capture_output=True, timeout=30)
    if result.returncode:
        # Never print SQL, service responses, tokens or passwords.
        raise RuntimeError(f"{args[0]} failed")
    return result.stdout


def sql(database, statement):
    return run("psql", "-XqAt", "-v", "ON_ERROR_STOP=1", "-d", database,
               "-1", "-f", "-", data=statement)


def request(port, path, body=None, token=None):
    with contextlib.closing(http.client.HTTPConnection("127.0.0.1", port, timeout=5)) as conn:
        headers = {"Content-Type": "application/json"}
        if token:
            headers["Authorization"] = "Bearer " + token
        conn.request("POST" if body else "GET", path, json.dumps(body) if body else None, headers)
        response = conn.getresponse()
        if response.status != 200:
            raise RuntimeError(f"Local Auth request failed ({response.status})")
        return json.load(response)


@contextlib.contextmanager
def local_auth(root, binary, database, before_start=None):
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        port = sock.getsockname()[1]
    origin = f"http://127.0.0.1:{port}"
    # Never inherit project configuration or reuse a signing secret after restore.
    env = {
        "GOMAXPROCS": "1",
        "GOTRUE_API_HOST": "127.0.0.1", "GOTRUE_API_PORT": str(port),
        "API_EXTERNAL_URL": origin, "GOTRUE_SITE_URL": origin,
        "GOTRUE_DB_DRIVER": "postgres", "DB_NAMESPACE": "auth",
        "GOTRUE_DB_DATABASE_URL": f"postgres://fixture_auth@/{database}?host={quote(root, safe='')}&sslmode=disable",
        "GOTRUE_DB_MIGRATIONS_PATH": str(binary.parent / "migrations"),
        "GOTRUE_DB_MAX_POOL_SIZE": "2",
        "GOTRUE_JWT_SECRET": secrets.token_hex(32), "GOTRUE_JWT_AUD": "authenticated",
        "GOTRUE_JWT_DEFAULT_GROUP_NAME": "authenticated",
        "GOTRUE_EXTERNAL_EMAIL_ENABLED": "true",
        # Disposable fixture only, no SMTP and no confirmation emails.
        "GOTRUE_MAILER_AUTOCONFIRM": "true",
        "GOTRUE_DISABLE_SIGNUP": "true" if database == "auth_target" else "false",
    }
    options = dict(cwd=root, env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if subprocess.run([binary, "migrate"], **options, timeout=30).returncode:
        raise RuntimeError("Local Auth migrations failed")
    if before_start:
        before_start()
    with subprocess.Popen([binary, "serve"], **options) as service:
        try:
            for _ in range(100):
                if service.poll() is not None:
                    raise RuntimeError("Local Auth stopped")
                try:
                    request(port, "/health")
                    break
                except ConnectionRefusedError:
                    time.sleep(0.05)
            else:
                raise RuntimeError("Local Auth startup timed out")
            yield port
        finally:
            service.terminate()
            try:
                service.wait(timeout=5)
            except subprocess.TimeoutExpired:
                service.kill()


def main():
    root = os.environ["PGHOST"]
    binary = Path(os.environ["ASL_TEST_AUTH"]).resolve(strict=True)
    if (not re.fullmatch(r"/tmp/asl-postgres\.[A-Za-z0-9]{8}", root)
            or os.environ["GNUPGHOME"] != root + "/gnupg"
            or sql("postgres", b"""select current_user = 'asl_test_admin'
              and current_setting('listen_addresses') = '' and inet_server_addr() is null
              and current_setting('data_directory') = current_setting('unix_socket_directories') || '/data'
            """) != b"t\n"):
        raise RuntimeError("Use the disposable cluster in run-local.sh")

    sql("postgres", b"""create role postgres nologin;
      create role fixture_auth login;
      alter role fixture_auth set search_path = auth;""")
    for database in ("auth_source", "auth_target"):
        run("createdb", database)
        sql(database, b"create schema auth authorization fixture_auth;")

    credentials = {"email": "fixture@example.invalid", "password": secrets.token_urlsafe(24)}
    with local_auth(root, binary, "auth_source") as port:
        user_id = request(port, "/signup", credentials)["user"]["id"]

    # Recreate the managed schema separately. Keep FK checks active for this fixture.
    query = b"""select u.id, i.id, i.user_id, u.email_confirmed_at, u.encrypted_password,
        (select count(*) from auth.sessions), (select count(*) from auth.refresh_tokens)
      from auth.users u full join auth.identities i on u.id=i.user_id order by u.id, i.id;"""
    before = sql("auth_source", query)
    dump = run("pg_dump", "--data-only", "--schema=auth", "--exclude-table-data=auth.schema_migrations",
               "--dbname=auth_source")
    sealed = run("gpg", "--batch", "--encrypt", "--recipient", "fixture@invalid.test", data=dump)
    restored = run("gpg", "--batch", "--decrypt", data=sealed)
    if not before or restored != dump:
        raise RuntimeError("Invalid synthetic archive")
    def restore_and_rehearse():
        sql("auth_target", restored)
        if sql("auth_target", query) != before:
            raise RuntimeError("Synthetic Auth comparison failed")
        # Exercise the actual Auth FK before starting the restored service.
        for migration in ("20261217002320_characters.sql", "20261217002321_dispatches.sql"):
            sql("auth_target", (Path("../migrations") / migration).read_bytes())
        run("psql", "-Xq", "-v", "ON_ERROR_STOP=1", "-d", "auth_target",
            "-v", "full=true", "-f", "rollback.sql")
        if sql("auth_target", query) != before:
            raise RuntimeError("Synthetic Auth changed during social migration rehearsal")

    with local_auth(root, binary, "auth_target", restore_and_rehearse) as port:
        session = request(port, "/token?grant_type=password", credentials)
        verified = request(port, "/user", token=session["access_token"])
        if verified["id"] != user_id or not verified.get("email_confirmed_at") or not verified["identities"]:
            raise RuntimeError("Restored synthetic account verification failed")
    print("PASS: restored Auth, social migrations and reversal check, fresh signing key and password login")


if __name__ == "__main__":
    main()
