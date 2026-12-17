create table asl_social.dispatches (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid(),
  character_id uuid not null,
  content text not null check (
    char_length(content) between 1 and 500 and content ~ '[^[:space:]]'
  ),
  mood text check (char_length(mood) <= 40),
  visibility text not null default 'private' check (visibility in ('private', 'community')),
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  -- The caller can supply a character ID but never its owner. This pair must
  -- exist on one character, including when the character is publicly readable.
  foreign key (owner_id, character_id)
    references asl_social.characters (owner_id, id) on delete cascade
);
alter table asl_social.dispatches enable row level security;
revoke all on asl_social.dispatches from public, anon, authenticated;

create index dispatches_by_character
  on asl_social.dispatches (character_id, created_at desc, id desc);
create index dispatches_by_owner
  on asl_social.dispatches (owner_id, created_at desc, id desc);
create index dispatches_community_feed
  on asl_social.dispatches (created_at desc, id desc) where visibility = 'community';

create trigger dispatches_touch before update on asl_social.dispatches
  for each row execute function asl_private.touch_updated_at();

create policy members_only on asl_social.dispatches as restrictive
  for all to authenticated
  using ((select auth.uid()) is not null and (select auth.jwt() ->> 'is_anonymous') = 'false');

create policy read_dispatches on asl_social.dispatches
  for select to authenticated
  using (
    owner_id = (select auth.uid()) or (
      visibility = 'community' and exists (
        select 1 from asl_social.characters c
        where c.id = dispatches.character_id and c.visibility = 'community'
      )
    )
  );

create policy create_dispatch on asl_social.dispatches
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and visibility = 'private');

create policy edit_dispatch on asl_social.dispatches
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (
    owner_id = (select auth.uid()) and (
      visibility = 'private' or exists (
        select 1 from asl_social.characters c
        where c.id = dispatches.character_id and c.visibility = 'community'
      )
    )
  );

create policy delete_dispatch on asl_social.dispatches
  for delete to authenticated
  using (owner_id = (select auth.uid()));

grant select (id, character_id, content, mood, visibility, created_at, updated_at),
      insert (character_id, content, mood),
      update (content, mood, visibility),
      delete
  on asl_social.dispatches to authenticated;
