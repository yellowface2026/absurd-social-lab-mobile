-- Disposable fixture only. Rehearse RECOVERY.md inside a transaction we undo.
\set ON_ERROR_STOP on
begin;
set local lock_timeout = '2s';
do $$
begin
  if current_user <> 'asl_test_admin' or current_setting('listen_addresses') <> ''
     or inet_server_addr() is not null or current_database() not in ('postgres', 'auth_target')
     or current_setting('unix_socket_directories') !~ '^/tmp/asl-postgres[.][A-Za-z0-9]{8}$'
     or current_setting('data_directory') <> current_setting('unix_socket_directories') || '/data'
     or row_security_active('asl_social.characters') then
    raise exception 'Only run via run-local.sh with full fixture visibility';
  end if;
end $$;
create temporary table original_users as select * from auth.users;
create function pg_temp.reverse_empty(with_dispatches boolean) returns void
language plpgsql as $$
begin
  if with_dispatches <> (to_regclass('asl_social.dispatches') is not null) then
    raise exception 'Unexpected migration state';
  end if;
  lock table asl_social.characters in access exclusive mode;
  if with_dispatches then
    lock table asl_social.dispatches in access exclusive mode;
    if row_security_active('asl_social.dispatches') or exists (select from asl_social.dispatches) then
      raise exception 'Dispatches not demonstrably empty' using errcode = 'P3001';
    end if;
  end if;
  if exists (select from asl_social.characters) then
    raise exception 'Characters not empty' using errcode = 'P3001';
  end if;
  if with_dispatches then drop table asl_social.dispatches restrict; end if;
  drop table asl_social.characters restrict;
  drop function asl_private.touch_updated_at() restrict;
  drop function asl_private.valid_attributes(jsonb) restrict;
  drop schema asl_social restrict;
  drop schema asl_private restrict;
end $$;

create function pg_temp.expect_refusal(both_applied boolean, expected text) returns void
language plpgsql as $$
begin
  begin
    perform pg_temp.reverse_empty(both_applied);
  exception when others then
    if sqlstate = expected then return; end if;
    raise;
  end;
  raise exception 'Rollback should have stopped';
end $$;

\o /dev/null
savepoint empty_tables;
insert into asl_social.characters (display_name, owner_id)
  select 'Keep', id from auth.users limit 1;
select pg_temp.expect_refusal(:'full', 'P3001');
\if :full
  insert into asl_social.dispatches (character_id, owner_id, content)
    select id, owner_id, 'Keep' from asl_social.characters;
  select pg_temp.expect_refusal(true, 'P3001');
  do $$
  begin
    if (select count(*) from asl_social.dispatches d join asl_social.characters c
        on d.character_id = c.id where d.content = 'Keep') <> 1 then
      raise exception 'Lost populated rows';
    end if;
  end $$;
\endif
rollback to empty_tables;
create temporary view unexpected_reader as select id from asl_social.characters;
select pg_temp.expect_refusal(:'full', '2BP01');
rollback to empty_tables;

select pg_temp.reverse_empty(:'full');
do $$
begin
  if to_regnamespace('asl_social') is not null or to_regnamespace('asl_private') is not null
     or exists (table auth.users except table original_users)
     or exists (table original_users except table auth.users) then
    raise exception 'Unexpected rollback result';
  end if;
end $$;
rollback;
\o
\echo PASS: empty reversal, populated and dependent refusal, synthetic users intact (both applied = :full)
