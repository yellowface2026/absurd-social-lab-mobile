-- Run via run-local.sh, which supplies the synthetic Auth roles and users.
\set ON_ERROR_STOP on
\o /dev/null
begin;
do $$
begin
  if current_user <> 'asl_test_admin' or current_setting('listen_addresses') <> '' then
    raise exception 'Only run against the disposable fixture created by run-local.sh';
  end if;
end $$;
create function pg_temp.ok(passed boolean, label text)
returns void language plpgsql security invoker as $$
begin
  if passed is not true then raise exception 'Failed: %', label; end if;
end $$;

-- Distinguish an intended rejection from a syntax error or missing relation.
create function pg_temp.denied(command text, expected text default '42501')
returns void language plpgsql security invoker as $$
begin
  begin
    execute command;
  exception when others then
    if sqlstate = expected then return; end if;
    raise;
  end;
  raise exception 'Expected SQLSTATE % from %', expected, command;
end $$;

select pg_temp.ok((select count(*) = 4 and bool_and(relrowsecurity)
  from pg_class where relnamespace = 'asl_social'::regnamespace and relkind = 'r'), 'RLS on all social tables');
set local role authenticated;
select pg_temp.ok(not has_schema_privilege('asl_private', 'USAGE')
  and not has_schema_privilege('asl_social','CREATE'), 'schema isolation');
select pg_temp.denied('select id from auth.users');
select pg_temp.denied('select owner_id from asl_social.characters');
select pg_temp.denied('select owner_id from asl_social.dispatches');
select pg_temp.denied('select * from asl_social.characters');
select pg_temp.denied('truncate asl_social.dispatches');
\echo PASS: RLS enabled, hidden account columns and limited grants

set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","is_anonymous":false}';
insert into asl_social.characters (display_name) values ('Rowan')
  returning id, created_at as created \gset a_
insert into asl_social.characters (display_name, introduction, attributes)
  values ('Tea', 'Just here', '{"tags":["calm","blue"],"mission":"Read","backstory":"Once"}')
  returning id \gset tea_
select pg_temp.ok((select count(*) = 2 from asl_social.characters where visibility = 'private'),
  'two private characters');
select pg_temp.denied($q$insert into asl_social.characters(display_name) values ('rOWAN')$q$, '23505');
select pg_temp.denied($q$insert into asl_social.characters(display_name) values (E' \t')$q$, '23514');
select pg_temp.denied($q$insert into asl_social.characters(display_name) values (repeat('x',49))$q$, '23514');
select pg_temp.denied($q$insert into asl_social.characters(display_name, introduction)
  values ('Intro',repeat('x',181))$q$, '23514');
select pg_temp.denied(format('update asl_social.characters set attributes=%L', bad), '23514')
  from (values ('[]'), ('{"email":"private"}'), ('{"ability":3}'), ('{"tags":{}}'),
               ('{"tags":[null]}'), ('{"tags":[" "]}'), ('{"tags":[1]}'),
               (jsonb_build_object('species', repeat('a',61))::text),
               (jsonb_build_object('tags',jsonb_build_array(repeat('a',121)))::text)) t(bad);
select pg_temp.denied($q$insert into asl_social.characters (owner_id,display_name)
  values ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb','Forged')$q$);
select pg_temp.denied($q$insert into asl_social.characters (visibility,display_name)
  values ('community','Early')$q$);
select pg_temp.denied($q$update asl_social.characters set owner_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'$q$);
select pg_temp.denied($q$update asl_social.characters set portrait_path='other/photo.jpg'$q$);
select pg_temp.denied('update asl_social.characters set id=gen_random_uuid()');
select pg_temp.denied('update asl_social.characters set created_at=now()');
select pg_temp.denied($q$update asl_social.characters set visibility='world'$q$, '23514');
\echo PASS: multiple characters, optional attributes, validation and immutable ownership

insert into asl_social.dispatches (character_id, content) values (:'a_id','First')
  returning id, created_at as created \gset post_
insert into asl_social.dispatches (character_id, content, mood) values (:'a_id','Draft','curious')
  returning id \gset draft_
select pg_temp.ok((select count(*) = 2 from asl_social.dispatches where visibility = 'private'),
  'private dispatches by default');
select pg_temp.denied($q$update asl_social.dispatches set visibility='community'$q$);
select pg_temp.denied($q$update asl_social.dispatches set content=E'\n\t '$q$, '23514');
select pg_temp.denied($q$update asl_social.dispatches set content=repeat('x',501)$q$, '23514');
select pg_temp.denied($q$update asl_social.dispatches set mood=repeat('x',41)$q$, '23514');
select pg_temp.denied('update asl_social.dispatches set updated_at=now()');
select pg_temp.denied(format('insert into asl_social.dispatches(character_id,content,visibility)
  values (%L,%L,%L)', :'a_id','Early','community'));
select pg_temp.denied(format('update asl_social.dispatches set character_id=%L', :'tea_id'));
select pg_temp.denied($q$update asl_social.dispatches set owner_id='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'$q$);
update asl_social.characters set introduction='Updated', visibility='community' where id=:'a_id';
update asl_social.dispatches set content='Published', visibility='community' where id=:'post_id';
select pg_temp.ok((select created_at=:'a_created' and updated_at>created_at and introduction='Updated'
  from asl_social.characters where id=:'a_id'), 'character timestamps');
select pg_temp.ok((select created_at=:'post_created' and updated_at>created_at and content='Published'
  from asl_social.dispatches where id=:'post_id'), 'dispatch timestamps');
\echo PASS: owner edits, private parent rule, timestamps and dispatch validation

select pg_temp.ok(asl_social.my_character_ids() =
  array(select id from asl_social.characters order by id), 'A recovers private and published IDs');
select pg_temp.denied('select asl_private.my_character_ids()');
select pg_temp.denied('select asl_social.my_character_ids(null::uuid)', '42883');
select pg_temp.ok(not pg_has_role(current_user, 'asl_character_reader', 'MEMBER')
  and not has_schema_privilege('asl_character_reader','asl_private','CREATE')
  and not has_column_privilege('asl_character_reader','asl_social.characters','display_name','SELECT')
  and not has_table_privilege('asl_character_reader','asl_social.characters','DELETE')
  and (select not (rolcanlogin or rolbypassrls or rolsuper) from pg_roles where rolname='asl_character_reader'),
  'reader has no bypass or client membership');
reset role;
select pg_temp.ok(not has_function_privilege('anon','asl_social.my_character_ids()', 'EXECUTE')
  and not has_function_privilege('anon','asl_private.my_character_ids()', 'EXECUTE'), 'anon cannot execute');
set local role anon;
select pg_temp.denied('select asl_social.my_character_ids()');
select pg_temp.denied('select id from asl_social.characters');
select pg_temp.denied('select id from asl_social.dispatches');
select pg_temp.denied($q$insert into asl_social.characters(display_name) values ('Guest')$q$);
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","is_anonymous":true}';
select pg_temp.ok(not exists(select id from asl_social.characters)
  and not exists(select id from asl_social.dispatches), 'anonymous sign-in hidden');
select pg_temp.ok(asl_social.my_character_ids()='{}'::uuid[], 'anonymous sign-in hidden in ID list');
select pg_temp.denied($q$insert into asl_social.characters(display_name) values ('Guest')$q$);
set local request.jwt.claims = '{"is_anonymous":false}';
select pg_temp.ok(not exists(select id from asl_social.characters), 'missing subject');
select pg_temp.ok(asl_social.my_character_ids()='{}'::uuid[], 'missing subject in ID list');
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"}';
select pg_temp.ok(not exists(select id from asl_social.dispatches), 'missing account type');
select pg_temp.ok(asl_social.my_character_ids()='{}'::uuid[], 'missing account type in ID list');
set local request.jwt.claims = '{"sub":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","is_anonymous":false}';
select pg_temp.denied($q$insert into asl_social.characters(display_name) values ('Missing account')$q$, '23503');
\echo PASS: unauthenticated, anonymous Auth and incomplete claims denied

set local request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","is_anonymous":false}';
select pg_temp.ok((select count(*)=1 and bool_and(id=:'a_id') from asl_social.characters)
  and (select count(*)=1 and bool_and(id=:'post_id') from asl_social.dispatches),
  'only community rows visible');
select pg_temp.ok(asl_social.my_character_ids()='{}'::uuid[], 'B has no IDs even when A is visible');
-- B can see the published rows. Verify column privacy separately from RLS.
select pg_temp.ok(not has_column_privilege('asl_social.characters','owner_id','SELECT')
  and not has_column_privilege('asl_social.dispatches','owner_id','SELECT'),
  'B has no effective owner column grant');
select pg_temp.denied('select owner_id as account from asl_social.characters');
select pg_temp.denied('select * from asl_social.dispatches');
select pg_temp.denied('select id from asl_social.dispatches where owner_id is not null');
select pg_temp.denied('select d.id,c.owner_id from asl_social.dispatches d
  join asl_social.characters c on c.id=d.character_id');
select pg_temp.denied('update asl_social.characters set introduction=null returning owner_id');
select pg_temp.denied('select row_to_json(d) from asl_social.dispatches d');
\echo PASS: B cannot project, filter, join or return protected owner identifiers
-- The FK rejects an author from A regardless of whether B can see the profile.
select pg_temp.denied(format('insert into asl_social.dispatches(character_id,content) values (%L,%L)',
  :'a_id','Forged'), '23503');
select pg_temp.denied(format('insert into asl_social.dispatches(character_id,content) values (%L,%L)',
  :'tea_id','Forged'), '23503');
select pg_temp.denied(format('insert into asl_social.dispatches(character_id,owner_id,content) values (%L,%L,%L)',
  :'a_id','aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa','Forged'));
with changed as (update asl_social.characters set display_name='Hijack' returning id)
  select pg_temp.ok(not exists(select from changed), 'B cannot edit A characters');
with changed as (delete from asl_social.characters returning id)
  select pg_temp.ok(not exists(select from changed), 'B cannot delete A characters');
with changed as (update asl_social.dispatches set content='Hijack' returning id)
  select pg_temp.ok(not exists(select from changed), 'B cannot edit A dispatches');
with changed as (delete from asl_social.dispatches returning id)
  select pg_temp.ok(not exists(select from changed), 'B cannot delete A dispatches');
insert into asl_social.characters(display_name) values ('Rowan') returning id \gset b_
select pg_temp.ok(asl_social.my_character_ids()=array[:'b_id'::uuid], 'B receives only B IDs');
\echo PASS: caller-only IDs, private and public ownership, no impersonation or anonymous access
insert into asl_social.dispatches(character_id,content) values (:'b_id','Only B') returning id \gset bpost_
select pg_temp.denied(format('update asl_social.dispatches set character_id=%L where id=%L', :'a_id', :'bpost_id'));
\echo PASS: B reads published rows only, cannot write through A, may reuse a display name

set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","is_anonymous":false}';
select pg_temp.ok((select count(*)=2 from asl_social.characters)
  and (select count(*)=2 from asl_social.dispatches)
  and (select content='Published' from asl_social.dispatches where id=:'post_id'),
  'A intact and B private');
update asl_social.characters set visibility='private' where id=:'a_id';
set local request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","is_anonymous":false}';
select pg_temp.ok(not exists(select id from asl_social.dispatches where id=:'post_id')
  and not exists(select id from asl_social.characters where id=:'a_id'), 'private parent hides published child');
delete from asl_social.dispatches where id=:'bpost_id';
select pg_temp.ok(not exists(select id from asl_social.dispatches), 'B owner delete');
insert into asl_social.dispatches(character_id,content) values (:'b_id','B survives');
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","is_anonymous":false}';
delete from asl_social.characters where id=:'a_id';
select pg_temp.ok(not exists(select id from asl_social.dispatches)
  and exists(select id from asl_social.characters where id=:'tea_id'), 'only the deleted author cascades');
insert into asl_social.dispatches(character_id,content) values (:'tea_id','Cascade');
reset role;
delete from auth.users where id='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
select pg_temp.ok((select count(*)=1 and bool_and(id=:'b_id') from asl_social.characters)
  and (select count(*)=1 and bool_and(character_id=:'b_id') from asl_social.dispatches),
  'deleting synthetic A leaves B untouched');
\ir interactions.sql
rollback;
\o
\echo PASS: visibility revocation, author and account cascades, B retained
