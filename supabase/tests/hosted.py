"""Manual post-deployment checks. Only use two dedicated, confirmed test users."""
import getpass
import json
import re
import secrets
import sys
import warnings
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener
from uuid import UUID

PROJECT = "oqmigiosrpxesyonafgv"
ORIGIN = f"https://{PROJECT}.supabase.co"
FIELDS = {
    "dispatch_likes": "dispatch_id,character_id",
    "replies": "id,dispatch_id,character_id,content,created_at",
    "characters": "id,display_name,introduction,attributes,portrait_path,visibility,created_at,updated_at",
    "dispatches": "id,character_id,content,mood,visibility,created_at,updated_at",
}


class Stop(Exception):
    """Only use fixed, non-sensitive diagnostic messages."""


def check(condition, label):
    if not condition:
        raise Stop(label)


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def configuration():
    settings = {}
    for line in (Path(__file__).resolve().parents[2] / ".env.local").read_text().splitlines():
        name, _, value = line.partition("=")
        if name in ("EXPO_PUBLIC_SUPABASE_URL", "EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY"):
            check(name not in settings, "Duplicate project configuration")
            settings[name] = value.strip().strip("\"'")
    check(settings.get("EXPO_PUBLIC_SUPABASE_URL", "").rstrip("/") == ORIGIN, "Wrong target")
    key = settings.get("EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "")
    check(re.fullmatch(r"sb_publishable_[a-zA-Z0-9_-]+", key), "Expected a publishable key")
    return key


class Suite:
    def __init__(self):
        self.key = configuration()
        self.http = build_opener(NoRedirect)
        self.sessions = {}
        self.users = {}
        self.marker = "ASL-QA-" + secrets.token_hex(8)
        self.characters = {}
        self.posts = {}

    def request(self, who, method, path, body=None, headers=None):
        h = {"apikey": self.key, "Content-Type": "application/json", **(headers or {})}
        if who:
            h["Authorization"] = "Bearer " + self.sessions[who]
        data = json.dumps(body).encode() if body is not None else None
        req = Request(ORIGIN + path, data=data, method=method, headers=h)
        try:
            response = self.http.open(req, timeout=20)
        except HTTPError as exc:
            response = exc
        with response:
            payload = response.read()
            return response.status, json.loads(payload) if payload else None

    def login(self, who):
        email = getpass.getpass(f"Test account {who} email (hidden): ").strip()
        password = getpass.getpass(f"Test account {who} password (hidden): ")
        status, data = self.request(None, "POST", "/auth/v1/token?grant_type=password",
                                    {"email": email, "password": password})
        check(status == 200 and data.get("access_token"), f"Login {who} failed")
        self.sessions[who] = data["access_token"]
        status, user = self.request(who, "GET", "/auth/v1/user")
        check(status == 200 and user.get("email_confirmed_at") and user.get("role") == "authenticated"
              and user.get("is_anonymous") is False, f"Unverified account {who}")
        self.users[who] = str(UUID(user["id"]))

    def rest(self, who, table, method="GET", body=None, select=None, **filters):
        check(method == "POST" or filters, "Refusing an unfiltered operation")
        if method in ("PATCH", "DELETE"):
            check("id" in filters, "Missing exact record ID")
        params = {"select": select or FIELDS[table]}
        params.update({k: "eq." + v for k, v in filters.items()})
        profile = "Accept-Profile" if method == "GET" else "Content-Profile"
        status, rows = self.request(who, method, "/rest/v1/" + table + "?" + urlencode(params),
                                    body, {profile: "asl_social", "Prefer": "return=representation"})
        raw = json.dumps(rows)
        check(all(uid not in raw for name, uid in self.users.items() if name != who),
              "Another account identifier was disclosed")
        if status < 300:
            check(isinstance(rows, list) and all("owner_id" not in row for row in rows),
                  "Unexpected representation or owner column exposed")
        return status, rows

    def rows(self, *args, **kwargs):
        status, rows = self.rest(*args, **kwargs)
        check(status in (200, 201), f"Unexpected Data API status {status}")
        return rows

    def create_pair(self, who):
        name = f"{self.marker}-{who}"
        character, = self.rows(who, "characters", "POST", {"display_name": name})
        cid = str(UUID(character["id"]))
        self.characters[who] = (cid, name)
        check(character["visibility"] == "private", "Character did not start private")
        post, = self.rows(who, "dispatches", "POST", {"character_id": cid, "content": name})
        self.posts[who] = str(UUID(post["id"]))
        check(post["visibility"] == "private", "Dispatch did not start private")
        print(f"PASS {who} created a private character and dispatch")

    def remove_pair(self, who):
        cid, name = self.characters[who]
        # Never cascade into an unexpected child. Leave uncertain results for review.
        posts = self.rows(who, "dispatches", character_id=cid)
        check(all(row["id"] == self.posts.get(who) and row["content"] == name for row in posts),
              "Unexpected child record")
        removed = self.rows(who, "characters", "DELETE", id=cid, display_name=name)
        check(len(removed) == 1 and removed[0]["id"] == cid, "Cleanup needs review")
        check(not self.rows(who, "characters", id=cid)
              and not self.rows(who, "dispatches", character_id=cid), "Cascade incomplete")
        del self.characters[who]

    def owned_ids(self, who):
        status, ids = self.request(who, "POST", "/rest/v1/rpc/my_character_ids", {},
                                   {"Content-Profile": "asl_social"})
        check(status == 200 and isinstance(ids, list)
              and all(isinstance(uid, str) and str(UUID(uid)) == uid for uid in ids)
              and len(ids) == len(set(ids)), "Unexpected owner list response")
        return set(ids)

    def verify_ownership(self, original):
        for who, other in (("A", "B"), ("B", "A")):
            check(self.owned_ids(who) == original[who] | {self.characters[who][0]},
                  "Owner list disclosed another account or omitted the caller")
            status, error = self.request(who, "POST", "/rest/v1/rpc/my_character_ids",
                                         {"owner_id": self.users[other]}, {"Content-Profile": "asl_social"})
            check(status == 404 and error.get("code") == "PGRST202", "Unexpected account argument accepted")

    def interactions(self, owner, member):
        from concurrent.futures import ThreadPoolExecutor

        host, actor = self.characters[owner][0], self.characters[member][0]
        post = self.posts[owner]

        def rpc(who, name, args, expected=(200,)):
            status, data = self.request(who, "POST", "/rest/v1/rpc/" + name, args,
                                        {"Content-Profile": "asl_social"})
            check(status in expected and all(uid not in json.dumps(data) for uid in self.users.values()),
                  f"Unexpected {name} response ({status})")
            return data

        def like(who, wanted, expected=(200,)):
            return rpc(who, "set_dispatch_like", {"target": post, "actor": actor, "wanted": wanted}, expected)

        def counts(likes, replies, shared=True):
            for who in (owner, member):
                args = {"targets": [post], "actor": self.characters[who][0]}
                result = rpc(who, "dispatch_counts", args)
                check(result == [{"dispatch_id": post, "likes": likes, "replies": replies,
                                  "liked": bool(likes and who == member),
                                  "can_interact": shared or who == owner}], "Wrong interaction counts")

        def denied(who):
            like(who, True, (403,))
            status, _ = self.rest(who, "replies", "POST", body)
            check(status == 403, "Reply unexpectedly accepted")

        body = {"dispatch_id": post, "character_id": actor, "content": self.marker}
        rpc(None, "dispatch_counts", {"targets": [post], "actor": None}, (401, 403))
        for table in ("dispatch_likes", "replies"):
            check(self.rest(None, table, dispatch_id=post)[0] in (401, 403), "Guest read")
        denied(owner)
        counts(0, 0)
        with ThreadPoolExecutor(max_workers=2) as pool:
            for result in pool.map(lambda _: like(member, True), range(2)):
                check(len(result) == 1 and result[0]["liked"], "Concurrent like failed")
        counts(1, 0)
        check(like(owner, False) == [], "Foreign unlike")
        row, = self.rows(member, "replies", "POST", body)
        rid = str(UUID(row["id"]))
        check(self.rows(owner, "replies", id=rid) == [row], "Reply missing")
        check(self.rows(owner, "replies", "DELETE", id=rid, dispatch_id=post) == [], "Foreign delete")
        check(self.rest(member, "replies", "PATCH", {"character_id": host}, id=rid)[0] == 403,
              "Reply reassignment")
        counts(1, 1)
        for who, table, uid in ((owner, "dispatches", post), (owner, "characters", host),
                                (member, "characters", actor)):
            self.rows(who, table, "PATCH", {"visibility": "private"}, id=uid)
            denied(member)
            for viewer in (owner, member):
                for resource in ("dispatch_likes", "replies"):
                    check(not self.rows(viewer, resource, dispatch_id=post), "Hidden interactions visible")
                if who == owner:
                    check(rpc(viewer, "dispatch_counts", {"targets": [post], "actor": actor}) == [],
                          "Hidden counts visible")
            if who == member:
                counts(0, 0, False)
            self.rows(who, table, "PATCH", {"visibility": "community"}, id=uid)
            counts(1, 1)
        check(self.rows(member, "replies", "DELETE", id=rid, dispatch_id=post, content=self.marker) == [row],
              "Own reply removal failed")
        like(member, False)
        counts(0, 0)
        print(f"PASS {member} on {owner}: concurrent likes, replies, ownership, withdrawal and counts")

    def exercise(self, interactions=False):
        for who in ("A", "B"):
            self.login(who)
        check(self.users["A"] != self.users["B"], "Two distinct test accounts required")
        status, _ = self.request(None, "POST", "/rest/v1/rpc/my_character_ids", {},
                                 {"Content-Profile": "asl_social"})
        check(status in (401, 403), "Anonymous owner lookup was not denied")
        original = {who: self.owned_ids(who) for who in ("A", "B")}
        check(original["A"].isdisjoint(original["B"]), "Account character lists overlap")
        self.create_pair("A")
        self.create_pair("B")
        self.verify_ownership(original)
        pairs = (("A", "B"), ("B", "A"))
        for owner, reader in pairs:
            cid, _ = self.characters[owner]
            post = self.posts[owner]
            for table, uid in (("characters", cid), ("dispatches", post)):
                previous_row, = self.rows(owner, table, id=uid)
                check(not self.rows(reader, table, id=uid), "Private record visible")
                status, result = self.rest(reader, table, "PATCH", {"visibility": "community"}, id=uid)
                check((status == 200 and result == []) or
                      (status == 403 and result.get("code") == "42501"), "Private edit succeeded")
                check(self.rows(owner, table, id=uid) == [previous_row], "Private record changed")
            author, = self.rows(owner, "characters", "PATCH",
                                {"visibility": "community", "introduction": "Beta"}, id=cid)
            check(author["visibility"] == "community" and author["introduction"] == "Beta",
                  "Owner edit failed")
            check(not self.rows(reader, "dispatches", id=post), "Private dispatch visible on public author")
            row, = self.rows(owner, "dispatches", "PATCH", {"visibility": "community"}, id=post)
            check(row["visibility"] == "community", "Dispatch publication failed")
        for owner, reader in pairs:
            cid, name = self.characters[owner]
            row, = self.rows(reader, "dispatches", id=self.posts[owner], visibility="community")
            check(row["content"] == name and row["character_id"] == cid, "Community dispatch missing")
            author, = self.rows(reader, "characters", id=cid, visibility="community")
            check(author["display_name"] == name, "Community author missing")
        self.verify_ownership(original)
        print("PASS caller-only private and shared IDs, anonymous denial and no account argument")
        print("PASS both directions: private reads and edits denied, published posts and authors visible")
        if interactions:
            for owner, reader in pairs:
                self.interactions(owner, reader)
        a, name = self.characters["A"]
        b, _ = self.characters["B"]
        post = self.posts["A"]
        published, = self.rows("A", "dispatches", id=post)
        for table, uid in (("characters", a), ("dispatches", post)):
            record, = self.rows("B", table, id=uid)
            check(record["visibility"] == "community" and record["id"] == uid, "Community read failed")
            for projection in ("owner_id", "*", "id,account:owner_id"):
                status, error = self.rest("B", table, select=projection, id=uid)
                check(status == 403 and error.get("code") == "42501", "Expected protected column denial")
            status, _ = self.rest(None, table, id=uid)
            check(status in (401, 403), "Unauthenticated read was not denied")
            status, result = self.rest("B", table, "PATCH", {"visibility": "private"}, id=uid)
            check((status == 200 and result == []) or
                  (status == 403 and result.get("code") == "42501"), "Cross-account edit succeeded")
            status, error = self.rest("B", table, "PATCH", {"owner_id": self.users["B"]}, id=uid)
            check(status == 403 and error.get("code") == "42501", "Ownership change not denied")
            status, result = self.rest("B", table, "DELETE", id=uid)
            check((status == 200 and result == []) or
                  (status == 403 and result.get("code") == "42501"), "Cross-account delete succeeded")
            check(self.rows("A", table, id=uid) == [record], "Denied operation changed the row")
        print("PASS community reads, protected owner columns, guest denial and cross-account edits/deletes")
        status, error = self.rest("A", "dispatches", "PATCH", {"character_id": b}, id=post)
        check(status == 403 and error.get("code") == "42501", "Reparenting not denied")
        self.rows("A", "characters", "PATCH", {"visibility": "private"}, id=a)
        check(not self.rows("B", "characters", id=a) and not self.rows("B", "dispatches", id=post),
              "Hidden parent or dispatch still visible")
        check(self.rows("A", "dispatches", id=post) == [published], "Hidden dispatch changed")
        print("PASS immutable author and withdrawal of community access")
        status, error = self.rest("B", "characters", "PATCH", {"portrait_path": "qa.jpg"}, id=b)
        check(status == 403 and error.get("code") == "42501", "Portrait mutation not denied")
        status, error = self.rest("B", "dispatches", "POST", {"character_id": a, "content": name})
        check(status == 409 and error.get("code") == "23503", "Foreign author constraint failed")
        check([p["id"] for p in self.rows("A", "dispatches", character_id=a)] == [post],
              "Unexpected dispatch after rejected request")
        print("PASS portrait protection and foreign author constraint")
        other = self.rows("B", "characters", id=b)
        other_post = self.rows("B", "dispatches", id=self.posts["B"])
        check(len(other) == len(other_post) == 1, "Missing B control rows")
        self.remove_pair("A")
        check(other == self.rows("B", "characters", id=b)
              and other_post == self.rows("B", "dispatches", id=self.posts["B"]),
              "Deleting A affected B")
        self.remove_pair("B")
        check(all(self.owned_ids(who) == ids for who, ids in original.items()), "Owner list cleanup failed")
        print("PASS deletion isolation and cleanup")

    def finish(self):
        clean = True
        for who in list(self.characters):
            try:
                self.remove_pair(who)
            except Exception:
                print(f"Manual cleanup required for {self.marker}-{who}")
                clean = False
        for who in self.sessions:
            try:
                status, _ = self.request(who, "POST", "/auth/v1/logout?scope=local")
                check(status in (200, 204), "Logout failed")
            except Exception:
                print(f"Verify sign-out for test session {who}")
                clean = False
        return clean


def main():
    if sys.argv[1:] not in (["--approved", PROJECT], ["--approved", PROJECT, "--interactions"]) or not sys.stdin.isatty():
        raise Stop("Requires explicit post-deployment approval and an interactive terminal")
    warnings.simplefilter("error", getpass.GetPassWarning)
    suite = Suite()
    print(f"Target {PROJECT}. Temporary community records will be visible. Marker {suite.marker}")
    check(input("Type the marker to authorize this run: ").strip() == suite.marker, "Cancelled")
    try:
        suite.exercise(interactions="--interactions" in sys.argv)
    finally:
        if not suite.finish():
            raise Stop("Review cleanup before any further run")


if __name__ == "__main__":
    try:
        main()
    except Stop as exc:
        sys.exit(str(exc))
    except (Exception, KeyboardInterrupt):
        sys.exit("Stopped. Check the run marker for leftover records before retrying.")
