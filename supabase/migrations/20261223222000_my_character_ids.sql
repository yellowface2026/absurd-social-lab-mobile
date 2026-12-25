-- The client cannot read owner_id. A separate, non-login function owner
-- gets only the two columns needed for this lookup and is subject to RLS.
create role asl_character_reader nologin noinherit;
grant select (id, owner_id) on asl_social.characters to asl_character_reader;

create policy read_own_character_ids on asl_social.characters
  for select to asl_character_reader
  using (owner_id = (select auth.uid())
    and (select auth.jwt() ->> 'is_anonymous') = 'false');

-- SQL-standard bodies bind names at definition time. Neither the reader nor
-- members need a grant to resolve names in the private schema at runtime.
create function asl_private.my_character_ids()
returns uuid[] language sql stable security definer
set search_path = ''
return array(
  select c.id from asl_social.characters as c
  where c.owner_id = (select auth.uid())
    and (select auth.jwt() ->> 'is_anonymous') = 'false'
  order by c.id
);
revoke all on function asl_private.my_character_ids() from public, anon, authenticated;
grant execute on function asl_private.my_character_ids() to authenticated;

-- Only the invoker wrapper is reachable through the Data API.
create function asl_social.my_character_ids()
returns uuid[] language sql stable security invoker
set search_path = ''
return asl_private.my_character_ids();
revoke all on function asl_social.my_character_ids() from public, anon, authenticated;
grant execute on function asl_social.my_character_ids() to authenticated;

-- Permit the ownership transfer only during this migration.
grant asl_character_reader to current_user;
grant create on schema asl_private to asl_character_reader;
alter function asl_private.my_character_ids() owner to asl_character_reader;
revoke create on schema asl_private from asl_character_reader;
revoke asl_character_reader from current_user;
