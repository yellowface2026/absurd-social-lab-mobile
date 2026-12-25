#!/usr/bin/env bash
# Requires PostgreSQL 16+ binaries on PATH. Only ever target our disposable cluster.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
unset PGSERVICE PGSERVICEFILE PGHOSTADDR PGOPTIONS PGPASSWORD PGPASSFILE
root=$(mktemp -d /tmp/asl-postgres.XXXXXXXX)
export PGHOST="$root" PGUSER=asl_test_admin PGDATABASE=postgres PGPORT=5432
cleanup() {
  if [[ -d "$root/gnupg" ]]; then gpgconf --homedir "$root/gnupg" --kill all || true; fi
  if [[ -f "$root/data/postmaster.pid" ]]; then pg_ctl -D "$root/data" -m fast -w stop >/dev/null; fi
  rm -rf -- "$root"
}
trap cleanup EXIT

initdb -D "$root/data" -U "$PGUSER" --auth-local=trust --auth-host=reject \
  --locale=C.UTF-8 --encoding=UTF8 --no-sync >/dev/null
pg_ctl -D "$root/data" -o "-h '' -k $root -B 16MB -N 12 -c jit=off -c log_min_error_statement=panic -c log_error_verbosity=terse" -l "$root/server.log" -w start >/dev/null \
  || { cat "$root/server.log"; exit 1; }

psql=(psql -X -q -v ON_ERROR_STOP=1)
"${psql[@]}" --single-transaction -f fixture.sql
"${psql[@]}" --single-transaction -f ../migrations/20261217002320_characters.sql
"${psql[@]}" -v full=false -f rollback.sql
"${psql[@]}" --single-transaction -f ../migrations/20261217002321_dispatches.sql
"${psql[@]}" -v full=true -f rollback.sql
"${psql[@]}" --single-transaction -f ../migrations/20261223222000_my_character_ids.sql
"${psql[@]}" --single-transaction -f ../migrations/20261225170000_portraits.sql
"${psql[@]}" --single-transaction -f ../migrations/20261225190000_interactions.sql
audit=$("${psql[@]}" -At -f ../check-interactions.sql)
[[ "$audit" == 't|t|t|t|t|t|t' ]] || { echo "Interaction audit failed: $audit"; exit 1; }
echo 'PASS: interaction catalog, policies and grants'
"${psql[@]}" -f authorization.sql
"${psql[@]}" -f portraits.sql

# Exercise a logical restore with a populated parent/child pair and actual ACLs.
"${psql[@]}" <<'SQL'
set role authenticated;
set request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","is_anonymous":false}';
insert into asl_social.characters (display_name) values ('Restore') returning id \gset
insert into asl_social.dispatches (character_id, content) values (:'id', 'Retained') returning id as post \gset
update asl_social.characters set visibility='community' where id=:'id';
update asl_social.dispatches set visibility='community' where id=:'post';
insert into asl_social.dispatch_likes values (:'post', :'id');
insert into asl_social.replies(dispatch_id, character_id, content) values (:'post', :'id', 'Retained reply');
update asl_social.characters set visibility='private' where id=:'id';
reset role;
set role service_role;
select asl_social.reserve_portrait(:'id') as portrait \gset
insert into storage.objects values ('asl-portraits',:'portrait','{"mimetype":"image/jpeg","size":99}');
select asl_social.change_portrait(:'id',null,'private',:'portrait');
SQL
pg_dump --format=custom --file="$root/snapshot"
if [[ ${ASL_TEST_GPG:-0} == 1 ]]; then
  # Throwaway key for this synthetic dump only. Never use for a real backup.
  export GNUPGHOME="$root/gnupg"
  mkdir -m 700 "$GNUPGHOME"
  gpg --batch --quiet --pinentry-mode loopback --passphrase '' --quick-generate-key \
    'Fixture <fixture@invalid.test>' rsa2048 encr 1d
  gpg --batch --quiet --encrypt --recipient fixture@invalid.test -o "$root/test.gpg" "$root/snapshot"
  gpg --batch --quiet --decrypt -o "$root/decrypted" "$root/test.gpg"
  cmp "$root/snapshot" "$root/decrypted"
  mv "$root/decrypted" "$root/snapshot"
  echo 'PASS: synthetic GnuPG round trip, identical archive bytes'
fi
createdb restored
pg_restore --single-transaction --exit-on-error --dbname=restored "$root/snapshot"
"${psql[@]}" -d restored <<'SQL'
set role authenticated;
set request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","is_anonymous":false}';
do $$
begin
  if asl_social.my_character_ids() is distinct from array(select id from asl_social.characters)
     or (select count(*) from asl_social.characters c join asl_social.dispatches d
      on d.character_id = c.id where c.portrait_path like c.id::text || '/%jpg' and c.display_name = 'Restore' and d.content = 'Retained') <> 1
    then raise exception 'Missing restored author or dispatch'; end if;
end $$;
set request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","is_anonymous":false}';
do $$
begin
  if asl_social.my_character_ids() is distinct from '{}'::uuid[]
     or exists (select id from asl_social.characters) or exists (select id from asl_social.dispatches)
     or exists (select id from asl_social.replies) or exists (select character_id from asl_social.dispatch_likes)
     or has_column_privilege('asl_social.characters', 'owner_id', 'SELECT')
    then raise exception 'Restored privacy checks failed'; end if;
end $$;
set request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","is_anonymous":false}';
update asl_social.characters set visibility='community' where display_name='Restore';
do $$
begin
  if not exists (select 1 from asl_social.replies r
    cross join lateral asl_social.dispatch_counts(array[r.dispatch_id], r.character_id) s
    where r.content='Retained reply' and s.likes=1 and s.replies=1 and s.liked)
    then raise exception 'Missing restored interactions'; end if;
end $$;
SQL
echo 'PASS: logical backup and restore, author link and account isolation'

if [[ ${ASL_TEST_REST:-0} == 1 ]]; then
  "${psql[@]}" <<'SQL'
create role gateway login noinherit;
grant anon, authenticated to gateway;
SQL
  node repository.mjs
fi

if [[ -n ${ASL_TEST_AUTH:-} ]]; then
  [[ ${ASL_TEST_GPG:-0} == 1 ]] || { echo 'Auth rehearsal requires ASL_TEST_GPG=1'; exit 1; }
  python3 auth_restore.py
fi
