-- Disposable plain PostgreSQL only. No Supabase connection or real identities.
do $$
begin
  if current_user <> 'asl_test_admin' or current_setting('listen_addresses') <> ''
     or to_regnamespace('auth') is not null then
    raise exception 'Use run-local.sh with an empty isolated test cluster';
  end if;
end $$;
create role anon nologin;
create role authenticated nologin;
create schema auth;
create table auth.users (id uuid primary key);
insert into auth.users values
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'),
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

create function auth.jwt() returns jsonb language sql stable as $$
  select nullif(current_setting('request.jwt.claims', true), '')::jsonb
$$;
create function auth.uid() returns uuid language sql stable as $$
  -- Match the hosted helper, which reads claims without nested auth lookups.
  select (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub')::uuid
$$;
grant usage on schema auth to authenticated, anon;

-- Simulate broad project defaults. The migrations must narrow these grants.
alter default privileges grant all on tables to authenticated, anon;
alter default privileges grant execute on functions to authenticated, anon;

-- Metadata only. Stand in for Storage, including a broad unrelated policy.
create role service_role nologin bypassrls;
create schema storage;
create table storage.objects (bucket_id text, name text, metadata jsonb);
alter table storage.objects enable row level security;
grant usage on schema storage to anon, authenticated, service_role;
grant select, insert, update, delete on storage.objects to service_role;
create policy fixture_allow on storage.objects for all to anon, authenticated using (true);
