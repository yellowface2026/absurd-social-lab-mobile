-- Only the isolated runner has this test administrator and Storage fixture.
\o /dev/null
begin;
do $$ begin
  if current_user <> 'asl_test_admin' or current_setting('listen_addresses') <> '' then
    raise exception 'Only run via run-local.sh';
  end if;
end $$;
create function pg_temp.expect(ok boolean) returns void language plpgsql as $$
begin if ok is not true then raise exception 'Portrait check failed'; end if; end $$;
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","is_anonymous":false}';
insert into asl_social.characters(display_name) values ('Portrait') returning id \gset
select pg_temp.expect(not has_function_privilege('authenticated', oid, 'execute')
  and not has_function_privilege('anon', oid, 'execute'))
  from pg_proc where pronamespace = 'asl_social'::regnamespace and proname like '%portrait%';
select pg_temp.expect(not has_column_privilege('asl_social.characters','portrait_path','update'));
do $$ begin
  insert into storage.objects(bucket_id,name) values ('asl-portraits','forged');
  raise exception 'direct upload permitted';
exception when insufficient_privilege then null; end $$;
reset role;
set local role service_role;
select asl_social.reserve_portrait(:'id') as photo \gset
select pg_temp.expect(not asl_social.change_portrait(:'id',null,'private',:'photo'));
insert into storage.objects values ('asl-portraits',:'photo','{"mimetype":"image/jpeg","size":2097153}');
select pg_temp.expect(not asl_social.change_portrait(:'id',null,'private',:'photo'));
update storage.objects set metadata = '{"mimetype":"image/png","size":800}';
select pg_temp.expect(not asl_social.change_portrait(:'id',null,'private',:'photo'));
update storage.objects set metadata = '{"mimetype":"image/jpeg","size":800}';
select pg_temp.expect(not asl_social.change_portrait(:'id',null,'community',:'photo'));
select pg_temp.expect(asl_social.change_portrait(:'id',null,'private',:'photo'));
select pg_temp.expect(cardinality(asl_social.retired_portraits())=0);
reset role;
set local role authenticated;
select pg_temp.expect((select portrait_path = :'photo' from asl_social.characters where id=:'id'));
update asl_social.characters set visibility='community' where id=:'id';
set local request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","is_anonymous":false}';
select pg_temp.expect((select portrait_path = :'photo' from asl_social.characters where id=:'id'));
select pg_temp.expect(not (:'id'=any(asl_social.my_character_ids())));
update storage.objects set name='forged';
delete from storage.objects;
select pg_temp.expect(not exists(select 1 from storage.objects));
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","is_anonymous":false}';
update asl_social.characters set visibility='private' where id=:'id';
set local request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","is_anonymous":false}';
select pg_temp.expect(not exists(select portrait_path from asl_social.characters where id=:'id'));
reset role;
set local role service_role;
select pg_temp.expect(exists(select 1 from storage.objects where name=:'photo'));
select asl_social.reserve_portrait(:'id') as second \gset
insert into storage.objects values ('asl-portraits',:'second','{"mimetype":"image/jpeg","size":1000}');
select pg_temp.expect(not asl_social.change_portrait(:'id',null,'private',:'second'));
select pg_temp.expect(asl_social.change_portrait(:'id',:'photo','private',:'second'));
select pg_temp.expect(asl_social.retired_portraits() = array[:'photo']);
select asl_social.ack_portraits(array[:'photo',:'second']);
select pg_temp.expect(asl_social.change_portrait(:'id',:'second','private',null));
select pg_temp.expect(asl_social.retired_portraits() = array[:'second']);
select asl_social.reserve_portrait(:'id') as third \gset
insert into storage.objects values ('asl-portraits',:'third','{"mimetype":"image/jpeg","size":15}');
select pg_temp.expect(asl_social.change_portrait(:'id',null,'private',:'third'));
select asl_social.reserve_portrait(:'id') as abandoned \gset
insert into storage.objects values ('asl-portraits',:'abandoned','{"mimetype":"image/jpeg","size":20}');
reset role;
update asl_private.portrait_queue set due_at=now() - interval '1 minute' where path=:'abandoned';
set local role service_role;
select pg_temp.expect(:'abandoned'=any(asl_social.retired_portraits()));
select set_config('fixture.expired',:'abandoned',true);
do $$ begin
  perform asl_social.change_portrait(id,portrait_path,'private',current_setting('fixture.expired'))
    from asl_social.characters;
  raise exception 'Expired reservation accepted';
exception when raise_exception then
  if sqlerrm <> 'Missing portrait reservation' then raise; end if;
end $$;
select pg_temp.expect((select portrait_path=:'third' from asl_social.characters where id=:'id'));
select asl_social.ack_portraits(array[:'abandoned']);
reset role;
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","is_anonymous":false}';
delete from asl_social.characters where id=:'id';
reset role;
set local role service_role;
select pg_temp.expect(asl_social.retired_portraits() = array[:'second',:'third']);
select asl_social.ack_portraits(array[:'second',:'third']);
rollback;
\echo PASS: private bucket isolation, reservation, attachment, privacy, replacement, stale write, removal and cascade
