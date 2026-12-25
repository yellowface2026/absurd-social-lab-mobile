-- Single-level community interactions. No account identifiers or cached counters.
create table asl_social.dispatch_likes (
  dispatch_id uuid not null references asl_social.dispatches(id) on delete cascade,
  character_id uuid not null references asl_social.characters(id) on delete cascade,
  primary key (dispatch_id, character_id)
);
create index likes_by_character on asl_social.dispatch_likes (character_id);

create table asl_social.replies (
  id uuid primary key default gen_random_uuid(),
  dispatch_id uuid not null references asl_social.dispatches(id) on delete cascade,
  character_id uuid not null references asl_social.characters(id) on delete cascade,
  content text not null check (char_length(content) between 1 and 500 and content ~ '[^[:space:]]'),
  created_at timestamptz not null default statement_timestamp()
);
create index replies_by_dispatch on asl_social.replies (dispatch_id, created_at, id);
create index replies_by_character on asl_social.replies (character_id);

alter table asl_social.dispatch_likes enable row level security;
alter table asl_social.replies enable row level security;
revoke all on asl_social.dispatch_likes, asl_social.replies from public, anon, authenticated, service_role;
grant select (dispatch_id, character_id), insert (dispatch_id, character_id), delete
  on asl_social.dispatch_likes to authenticated;
grant select (id, dispatch_id, character_id, content, created_at),
      insert (dispatch_id, character_id, content), delete on asl_social.replies to authenticated;

-- Resolve the entire public chain through existing RLS, even for the post owner.
-- Bind names at definition time so members never need private schema usage.
create function asl_private.community_dispatch(target uuid)
returns boolean language sql stable security invoker set search_path = ''
return exists (
  select 1 from asl_social.dispatches d join asl_social.characters c on c.id = d.character_id
  where d.id = target and d.visibility = 'community' and c.visibility = 'community'
);

create function asl_private.community_actor(actor uuid)
returns boolean language sql stable security invoker set search_path = ''
return exists (
  select 1 from asl_social.characters c where c.id = actor and c.visibility = 'community'
);

revoke all on function asl_private.community_dispatch(uuid), asl_private.community_actor(uuid)
  from public, anon, authenticated, service_role;
grant execute on function asl_private.community_dispatch(uuid), asl_private.community_actor(uuid)
  to authenticated;

-- Restrictive rules cover reads, inserts and removals, including future policies.
create policy visible_likes on asl_social.dispatch_likes as restrictive for all to authenticated
  using ((select auth.uid()) is not null and (select auth.jwt() ->> 'is_anonymous') = 'false'
    and asl_private.community_dispatch(dispatch_id) and asl_private.community_actor(character_id));
create policy read_likes on asl_social.dispatch_likes for select to authenticated using (true);
create policy like_as_own on asl_social.dispatch_likes for insert to authenticated
  with check (character_id = any (asl_social.my_character_ids()));
create policy unlike_as_own on asl_social.dispatch_likes for delete to authenticated
  using (character_id = any (asl_social.my_character_ids()));

create policy visible_replies on asl_social.replies as restrictive for all to authenticated
  using ((select auth.uid()) is not null and (select auth.jwt() ->> 'is_anonymous') = 'false'
    and asl_private.community_dispatch(dispatch_id) and asl_private.community_actor(character_id));
create policy read_replies on asl_social.replies for select to authenticated using (true);
create policy reply_as_own on asl_social.replies for insert to authenticated
  with check (character_id = any (asl_social.my_character_ids()));
create policy remove_own_reply on asl_social.replies for delete to authenticated
  using (character_id = any (asl_social.my_character_ids()));

-- One snapshot for a whole feed page. No row, even a zero count, for hidden posts.
create function asl_social.dispatch_counts(targets uuid[], actor uuid)
returns table (dispatch_id uuid, likes bigint, replies bigint, liked boolean, can_interact boolean)
language sql stable security invoker set search_path = ''
begin atomic
  with eligible as (
    select asl_private.community_actor(actor) and actor = any (asl_social.my_character_ids()) as allowed
  )
  select t.id,
    (select count(*) from asl_social.dispatch_likes l where l.dispatch_id = t.id),
    (select count(*) from asl_social.replies r where r.dispatch_id = t.id),
    e.allowed and exists (select 1 from asl_social.dispatch_likes l
                          where l.dispatch_id = t.id and l.character_id = actor),
    e.allowed
  from (select distinct unnest(targets) as id) t cross join eligible e
  where cardinality(targets) <= 30 and asl_private.community_dispatch(t.id);
end;

-- Set a desired state instead of toggling on the server. Repeated taps or
-- concurrent devices cannot create a second row. Return fresh counts after DML.
create function asl_social.set_dispatch_like(target uuid, actor uuid, wanted boolean)
returns table (dispatch_id uuid, likes bigint, replies bigint, liked boolean, can_interact boolean)
language sql volatile security invoker set search_path = ''
begin atomic
  insert into asl_social.dispatch_likes (dispatch_id, character_id)
    select target, actor where wanted on conflict do nothing;
  delete from asl_social.dispatch_likes l
    where not wanted and l.dispatch_id = target and l.character_id = actor;
  select s.* from asl_social.dispatch_counts(array[target], actor) s
    where s.can_interact and wanted is not null;
end;

revoke all on function asl_social.dispatch_counts(uuid[], uuid), asl_social.set_dispatch_like(uuid, uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function asl_social.dispatch_counts(uuid[], uuid), asl_social.set_dispatch_like(uuid, uuid, boolean)
  to authenticated;
