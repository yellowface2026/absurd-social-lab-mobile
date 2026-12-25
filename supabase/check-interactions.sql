-- Read-only after migration 20261225190000. Expect every result to be true.
with clients as (
  select oid, rolname, rolsuper, rolbypassrls from pg_roles where rolname in ('anon','authenticated')
), interactions as (
  select oid, relname, relrowsecurity from pg_class where relnamespace = 'asl_social'::regnamespace
    and relname in ('dispatch_likes','replies') and relkind = 'r'
), routines as (
  select oid, prosecdef, proconfig from pg_proc where oid in (
    'asl_social.dispatch_counts(uuid[],uuid)'::regprocedure,
    'asl_social.set_dispatch_like(uuid,uuid,boolean)'::regprocedure,
    'asl_private.community_actor(uuid)'::regprocedure,
    'asl_private.community_dispatch(uuid)'::regprocedure
  )
)
select
  (select count(*)=2 and bool_and(relrowsecurity) from interactions) as rls,
  (select count(*)=8 and count(*) filter (where permissive='RESTRICTIVE' and cmd='ALL')=2
    from pg_policies where schemaname='asl_social' and tablename in ('dispatch_likes','replies')) as policies,
  (select count(*)=2 and bool_and(not rolsuper and not rolbypassrls
     and not has_schema_privilege(oid,'asl_private','USAGE')
     and not has_column_privilege(oid,'asl_social.characters','owner_id','SELECT')
     and not has_column_privilege(oid,'asl_social.dispatches','owner_id','SELECT'))
    from clients) as private_ownership,
  (select count(*)=4 and bool_and(not prosecdef and proconfig @> array['search_path=""']
    and has_function_privilege('authenticated',oid,'EXECUTE')
    and not has_function_privilege('anon',oid,'EXECUTE')) from routines) as invoker_only,
  (select bool_and(not has_table_privilege(c.oid,t.oid,'TRUNCATE,REFERENCES,TRIGGER,UPDATE,INSERT,SELECT')
      and has_table_privilege(c.oid,t.oid,'DELETE') = (c.rolname='authenticated'))
    from interactions t cross join clients c) as table_grants,
  (select bool_and(not has_column_privilege(c.oid,t.oid,a.attnum,'UPDATE,REFERENCES')
      and has_column_privilege(c.oid,t.oid,a.attnum,'SELECT') = (c.rolname='authenticated')
      and has_column_privilege(c.oid,t.oid,a.attnum,'INSERT') =
        (c.rolname='authenticated' and a.attname in ('dispatch_id','character_id','content')))
    from interactions t join pg_attribute a on a.attrelid=t.oid cross join clients c
    where a.attnum>0 and not a.attisdropped) as column_grants,
  not exists (select from pg_publication_tables where schemaname='asl_social') as no_publication;
