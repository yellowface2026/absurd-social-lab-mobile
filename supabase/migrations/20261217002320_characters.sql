-- Fail on a namespace collision in the shared project. Never adopt existing objects.
create schema asl_social;
create schema asl_private;
revoke all on schema asl_social, asl_private from public, anon, authenticated;
grant usage on schema asl_social to authenticated;

-- Only the optional form fields are accepted. No arbitrary snapshot metadata.
create function asl_private.valid_attributes(attrs jsonb)
returns boolean language plpgsql immutable strict security invoker
set search_path = ''
as $$
declare
  field record;
  max_chars integer;
  tag jsonb;
  tags_length integer := 0;
begin
  if jsonb_typeof(attrs) <> 'object' then return false; end if;
  for field in select * from jsonb_each(attrs) loop
    if field.key = 'tags' then
      if jsonb_typeof(field.value) <> 'array' then return false; end if;
      for tag in select value from jsonb_array_elements(field.value) loop
        if jsonb_typeof(tag) <> 'string' or (tag #>> '{}') !~ '[^[:space:]]'
          then return false; end if;
        -- Include the commas in the form's 120-character budget.
        tags_length := tags_length + char_length(tag #>> '{}') + 1;
        if tags_length > 121 then return false; end if;
      end loop;
    else
      max_chars := case field.key
        when 'species' then 60
        when 'occupation' then 80
        when 'ability' then 120
        when 'weakness' then 120
        when 'alignment' then 80
        when 'mission' then 180
        when 'backstory' then 1200
      end;
      if max_chars is null or jsonb_typeof(field.value) <> 'string'
         or char_length(field.value #>> '{}') > max_chars
        then return false; end if;
    end if;
  end loop;
  return true;
end;
$$;
revoke all on function asl_private.valid_attributes(jsonb) from public, anon, authenticated;
grant execute on function asl_private.valid_attributes(jsonb) to authenticated;

create function asl_private.touch_updated_at()
returns trigger language plpgsql security invoker
set search_path = ''
as $$
begin
  new.updated_at := statement_timestamp();
  return new;
end;
$$;
revoke all on function asl_private.touch_updated_at() from public, anon, authenticated;

create table asl_social.characters (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  display_name text not null check (
    char_length(display_name) between 1 and 48
    and display_name !~ '^[[:space:]]|[[:space:]]$'
  ),
  introduction text check (char_length(introduction) <= 180),
  attributes jsonb check (asl_private.valid_attributes(attributes)),
  -- Reserved for the future validated Storage attachment flow.
  portrait_path text check (portrait_path is null),
  visibility text not null default 'private' check (visibility in ('private', 'community')),
  created_at timestamptz not null default statement_timestamp(),
  updated_at timestamptz not null default statement_timestamp(),
  unique (owner_id, id)
);
alter table asl_social.characters enable row level security;
revoke all on asl_social.characters from public, anon, authenticated;

create unique index characters_name_per_owner
  on asl_social.characters (owner_id, lower(display_name));

create trigger characters_touch before update on asl_social.characters
  for each row execute function asl_private.touch_updated_at();

-- A Supabase anonymous sign-in also uses the authenticated role.
-- Require a permanent account for every operation, even under future policies.
create policy members_only on asl_social.characters as restrictive
  for all to authenticated
  using ((select auth.uid()) is not null and (select auth.jwt() ->> 'is_anonymous') = 'false');

create policy read_characters on asl_social.characters
  for select to authenticated
  using (owner_id = (select auth.uid()) or visibility = 'community');

create policy create_character on asl_social.characters
  for insert to authenticated
  with check (owner_id = (select auth.uid()) and visibility = 'private');

create policy edit_character on asl_social.characters
  for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy delete_character on asl_social.characters
  for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Explicit projections keep the Auth UUID out of community data.
grant select (id, display_name, introduction, attributes, portrait_path, visibility, created_at, updated_at),
      insert (display_name, introduction, attributes),
      update (display_name, introduction, attributes, visibility),
      delete
  on asl_social.characters to authenticated;
