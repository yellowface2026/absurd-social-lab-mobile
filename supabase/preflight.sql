-- Metadata only. Run in the selected project's SQL Editor. No data rows,
-- user identities, role passwords, function bodies or connection strings.
begin read only;

with clients as (
  select oid, rolname, rolsuper, rolbypassrls, rolinherit
  from pg_roles where rolname in ('anon','authenticated','authenticator')
), relations as (
  select c.oid, n.nspname, c.relname, c.relkind, c.relrowsecurity
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r','p','v','m','f')
    and n.nspname !~ '^pg_' and n.nspname <> 'information_schema'
), checks as (
  select 'prerequisites' as section, jsonb_build_object(
    'postgres', current_setting('server_version'),
    'uuid_generator', to_regprocedure('pg_catalog.gen_random_uuid()') is not null,
    'auth_users', to_regclass('auth.users') is not null,
    'uid', to_regprocedure('auth.uid()') is not null,
    'jwt', to_regprocedure('auth.jwt()') is not null,
    'migration_history_present', to_regclass('supabase_migrations.schema_migrations') is not null,
    'social_exists', to_regnamespace('asl_social') is not null,
    'private_exists', to_regnamespace('asl_private') is not null
  ) as detail
  union all
  select 'schema', jsonb_build_object('name', nspname, 'owner', pg_get_userbyid(nspowner),
    'client_grants', (select jsonb_object_agg(c.rolname, jsonb_build_object(
      'usage',has_schema_privilege(c.oid,n.oid,'USAGE'),
      'create',has_schema_privilege(c.oid,n.oid,'CREATE'))) from clients c))
  from pg_namespace n where nspname !~ '^pg_' and nspname <> 'information_schema'
  union all
  select 'client_role', to_jsonb(c) - 'oid' || jsonb_build_object(
    'inherits_privileges_of', array(select r.rolname from pg_roles r
      where c.oid <> r.oid and pg_has_role(c.oid, r.oid, 'USAGE')))
  from clients c
  union all
  select 'relation', to_jsonb(t) - 'oid' || jsonb_build_object('client_grants',
    (select jsonb_object_agg(c.rolname, jsonb_build_object(
       'schema_usage',has_schema_privilege(c.oid,t.nspname,'USAGE'),
       'select',has_table_privilege(c.oid,t.oid,'SELECT'),
       'insert',has_table_privilege(c.oid,t.oid,'INSERT'),
       'update',has_table_privilege(c.oid,t.oid,'UPDATE'),
       'delete',has_table_privilege(c.oid,t.oid,'DELETE')))
     from clients c))
  from relations t
  union all
  select 'default_grant', jsonb_build_object('schema',coalesce(n.nspname,'all schemas'),
    'creator',pg_get_userbyid(d.defaclrole),'type',d.defaclobjtype,
    'grantee',case when a.grantee=0 then 'PUBLIC' else pg_get_userbyid(a.grantee) end,
    'privilege',a.privilege_type)
  from pg_default_acl d left join pg_namespace n on d.defaclnamespace=n.oid
  cross join lateral aclexplode(d.defaclacl) a
  where d.defaclnamespace=0 or n.nspname in ('public','asl_social','asl_private')
  union all
  select 'ddl_hook', jsonb_build_object('name',evtname,'event',evtevent,'enabled',evtenabled)
  from pg_event_trigger
  union all
  select 'publication', jsonb_build_object('name',pubname,'all_tables',puballtables)
  from pg_publication
  union all
  select 'social_publication', jsonb_build_object('name',pubname,'table',tablename)
  from pg_publication_tables where schemaname='asl_social'
  union all
  select 'social_policy', jsonb_build_object('table',tablename,'policy',policyname,
    'roles',roles,'command',cmd,'type',permissive)
  from pg_policies where schemaname='asl_social'
  union all
  select 'social_column',jsonb_build_object(
    'table',t.relname,'column',a.attname,'role',c.rolname,
    'read',has_column_privilege(c.oid,t.oid,a.attnum,'SELECT'),
    'insert',has_column_privilege(c.oid,t.oid,a.attnum,'INSERT'),
    'update',has_column_privilege(c.oid,t.oid,a.attnum,'UPDATE'))
  from relations t join pg_attribute a on a.attrelid=t.oid cross join clients c
  where t.nspname='asl_social' and a.attnum>0 and not a.attisdropped
)
select section, detail from checks order by section, detail;
rollback;
