-- Included inside authorization.sql's disposable transaction before rollback.
-- A has been deleted there, so set up independent pairs under a savepoint.
savepoint interactions;
insert into auth.users values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","is_anonymous":false}';
insert into asl_social.characters(display_name) values ('Host') returning id \gset host_
update asl_social.characters set visibility='community' where id=:'host_id';
insert into asl_social.dispatches(character_id,content) values (:'host_id','Thread') returning id \gset thread_
select pg_temp.denied(format('select * from asl_social.set_dispatch_like(%L,%L,true)', :'thread_id', :'host_id'));
select pg_temp.denied(format('insert into asl_social.replies(dispatch_id,character_id,content) values (%L,%L,%L)',
  :'thread_id', :'host_id', 'Private'));
update asl_social.dispatches set visibility='community' where id=:'thread_id';

set local request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","is_anonymous":false}';
select pg_temp.denied(format('insert into asl_social.dispatch_likes values (%L,%L)', :'thread_id', :'b_id'));
update asl_social.characters set visibility='community' where id=:'b_id';
select pg_temp.denied(format('insert into asl_social.dispatch_likes values (%L,%L)', :'thread_id', :'host_id'));
select pg_temp.denied(format('insert into asl_social.replies(dispatch_id,character_id,content) values (%L,%L,%L)',
  :'thread_id', :'host_id', 'Forged'));
select pg_temp.denied(format('insert into asl_social.replies(dispatch_id,character_id,content) values (%L,%L,%L)',
  :'thread_id', :'b_id', bad), '23514') from (values (E' \n'), (repeat('x',501))) t(bad);
select pg_temp.denied('update asl_social.replies set content=''Changed''');
select pg_temp.denied('update asl_social.dispatch_likes set character_id=gen_random_uuid()');
select pg_temp.denied('truncate asl_social.dispatch_likes');
select pg_temp.denied('truncate asl_social.replies');
select pg_temp.denied('insert into asl_social.replies(id) values (gen_random_uuid())');
select pg_temp.ok((select liked and likes=1 and replies=0 from
  asl_social.set_dispatch_like(:'thread_id', :'b_id', true)), 'like');
select pg_temp.ok((select liked and likes=1 from
  asl_social.set_dispatch_like(:'thread_id', :'b_id', true)), 'idempotent like');
select pg_temp.denied(format('insert into asl_social.dispatch_likes values (%L,%L)', :'thread_id', :'b_id'), '23505');
insert into asl_social.replies(dispatch_id,character_id,content) values (:'thread_id', :'b_id','Answer') returning id \gset answer_
set local request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","is_anonymous":true}';
select pg_temp.ok(not exists(select from asl_social.dispatch_likes) and not exists(select from asl_social.replies)
  and not exists(select from asl_social.dispatch_counts(array[:'thread_id'::uuid],null)), 'anonymous session hidden');
select pg_temp.denied(format('select * from asl_social.set_dispatch_like(%L,%L,true)', :'thread_id', :'b_id'));
set local role anon;
select pg_temp.denied('select * from asl_social.dispatch_counts(array[]::uuid[],null)');
select pg_temp.denied('select id from asl_social.replies');
set local role authenticated;
set local request.jwt.claims = '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","is_anonymous":false}';
with removed as (delete from asl_social.replies returning id)
  select pg_temp.ok(not exists(select from removed), 'foreign reply deletion');
select pg_temp.ok(not exists(select from asl_social.set_dispatch_like(:'thread_id', :'b_id', false)), 'foreign unlike');
select pg_temp.ok((select likes=1 and replies=1 and not liked and can_interact
  from asl_social.dispatch_counts(array[:'thread_id'::uuid],:'host_id')), 'counts unchanged');
update asl_social.dispatches set visibility='private' where id=:'thread_id';
select pg_temp.ok(not exists(select from asl_social.dispatch_likes) and not exists(select from asl_social.replies)
  and not exists(select from asl_social.dispatch_counts(array[:'thread_id'::uuid],null)), 'private thread even to owner');
update asl_social.dispatches set visibility='community' where id=:'thread_id';
update asl_social.characters set visibility='private' where id=:'host_id';
select pg_temp.ok(not exists(select from asl_social.dispatch_likes) and not exists(select from asl_social.replies)
  and not exists(select from asl_social.dispatch_counts(array[:'thread_id'::uuid],null)), 'private host even to owner');
update asl_social.characters set visibility='community' where id=:'host_id';
set local request.jwt.claims = '{"sub":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","is_anonymous":false}';
update asl_social.characters set visibility='private' where id=:'b_id';
select pg_temp.ok((select likes=0 and replies=0 and not liked and not can_interact
  from asl_social.dispatch_counts(array[:'thread_id'::uuid],:'b_id')), 'private participant');
update asl_social.characters set visibility='community' where id=:'b_id';
savepoint participant;
delete from asl_social.characters where id=:'b_id';
reset role;
select pg_temp.ok(not exists(select from asl_social.dispatch_likes) and not exists(select from asl_social.replies),
  'participant deletion cascades');
rollback to participant;
reset role;
delete from asl_social.dispatches where id=:'thread_id';
select pg_temp.ok(not exists(select from asl_social.dispatch_likes) and not exists(select from asl_social.replies),
  'thread deletion cascades');
rollback to interactions;
\echo PASS: interaction ownership, counts, idempotency, privacy, withdrawal and cascades
