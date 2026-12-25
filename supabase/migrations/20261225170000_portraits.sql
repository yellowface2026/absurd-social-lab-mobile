-- Only the portrait Edge Function talks to the private bucket. Deny direct
-- clients even if a future permissive policy covers several buckets.
create policy asl_no_direct_portraits on storage.objects as restrictive
  for all to anon, authenticated
  using (bucket_id <> 'asl-portraits')
  with check (bucket_id <> 'asl-portraits');

alter table asl_social.characters drop constraint characters_portrait_path_check,
  add constraint characters_portrait_path_check check (
    portrait_path is null or (
      split_part(portrait_path, '/', 1) = id::text and
      portrait_path ~ '^[0-9a-f-]{36}/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}[.]jpg$'
    )
  );

-- Unfinished uploads expire. Attached objects have no queue entry.
create table asl_private.portrait_queue (
  path text primary key,
  due_at timestamptz not null default (clock_timestamp() + interval '15 minutes'),
  pending boolean not null default true
);
alter table asl_private.portrait_queue enable row level security;
revoke all on asl_private.portrait_queue from public, anon, authenticated, service_role;
grant select, insert (path), update (due_at), delete on asl_private.portrait_queue to service_role;
grant usage on schema asl_social to service_role;
grant execute on function asl_private.valid_attributes(jsonb) to service_role;
grant select (id, portrait_path, visibility), update (portrait_path)
  on asl_social.characters to service_role;

-- Only the trigger role may consume reservations and enqueue detached paths
-- during owner deletes (including cascades). It has no profile or Auth access.
create role asl_portrait_queue nologin noinherit;
grant usage on schema asl_private to asl_portrait_queue;
grant select, insert, delete on asl_private.portrait_queue to asl_portrait_queue;
create policy manage_queue on asl_private.portrait_queue to asl_portrait_queue using (true);

create function asl_private.track_portrait() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    if new.portrait_path is not distinct from old.portrait_path then return new; end if;
    if new.portrait_path is not null then
      delete from asl_private.portrait_queue
        where path = new.portrait_path and pending and due_at > clock_timestamp();
      if not found then raise exception 'Missing portrait reservation'; end if;
    end if;
  end if;
  if old.portrait_path is not null then
    insert into asl_private.portrait_queue(path, due_at, pending)
      values (old.portrait_path, clock_timestamp(), false);
  end if;
  return null;
end $$;
revoke all on function asl_private.track_portrait() from public, anon, authenticated;
create trigger track_portrait after update of portrait_path or delete on asl_social.characters
  for each row execute function asl_private.track_portrait();
grant asl_portrait_queue to current_user;
grant create on schema asl_private to asl_portrait_queue;
alter function asl_private.track_portrait() owner to asl_portrait_queue;
revoke create on schema asl_private from asl_portrait_queue;
revoke asl_portrait_queue from current_user;

-- SQL-standard bodies bind private names here. No private schema usage or
-- owner column grants to the API roles. Ownership is checked via the member's
-- my_character_ids() in the Edge Function before any service operation.
create function asl_social.reserve_portrait(target_id uuid) returns text
language sql volatile security invoker set search_path = ''
begin atomic
  insert into asl_private.portrait_queue(path)
    select id::text || '/' || gen_random_uuid()::text || '.jpg'
    from asl_social.characters where id = target_id returning path;
end;

create function asl_social.change_portrait(target_id uuid, prior text, audience text, replacement text)
returns boolean language sql volatile security invoker set search_path = ''
begin atomic
  with changed as (
    update asl_social.characters set portrait_path = replacement
    where id = target_id and visibility = audience and portrait_path is not distinct from prior
      and (replacement is null or exists (
        select 1 from storage.objects where bucket_id = 'asl-portraits' and name = replacement
          and metadata->>'mimetype' = 'image/jpeg'
          and (metadata->>'size')::bigint between 1 and 2097152
      ))
    returning id
  ) select exists (select 1 from changed);
end;

-- Lock reservations before reporting them expired, so a concurrent commit
-- can never race cleanup. Acknowledge only after Storage API removal.
create function asl_social.retired_portraits() returns text[]
language sql volatile security invoker set search_path = ''
return array(
  select path from asl_private.portrait_queue
    where due_at <= clock_timestamp() order by due_at limit 10 for update skip locked
);

create function asl_social.ack_portraits(paths text[]) returns void
language sql volatile security invoker set search_path = ''
begin atomic
  delete from asl_private.portrait_queue where path = any(paths) and due_at <= clock_timestamp();
end;

revoke all on function asl_social.reserve_portrait(uuid),
  asl_social.change_portrait(uuid,text,text,text), asl_social.retired_portraits(),
  asl_social.ack_portraits(text[]) from public, anon, authenticated;
grant execute on function asl_social.reserve_portrait(uuid),
  asl_social.change_portrait(uuid,text,text,text), asl_social.retired_portraits(),
  asl_social.ack_portraits(text[]) to service_role;
