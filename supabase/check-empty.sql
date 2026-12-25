-- Initial mobile deployment only. Run with db query --read-only on the explicit
-- mobile ref. Return counts and metadata only. Never copy account records.
select current_setting('transaction_read_only') as read_only,
       current_setting('server_version') as version,
       array(select oid::regclass::text from pg_class
             where relnamespace in ('auth'::regnamespace, 'storage'::regnamespace,
                                    'vault'::regnamespace, 'realtime'::regnamespace)
               and relkind in ('r','p') and row_security_active(oid)) as rls_filtered,
       (select count(*) from auth.users) as users,
       (select count(*) from auth.identities) as identities,
       (select count(*) from auth.sessions) as sessions,
       (select count(*) from auth.refresh_tokens) as refresh_tokens,
       (select count(*) from auth.mfa_factors) as factors,
       (select count(*) from storage.buckets) as buckets,
       (select count(*) from storage.objects) as objects,
       (select count(*) from vault.secrets) as vault_entries,
       (select count(*) from realtime.messages) as messages,
       (select count(*) from pg_largeobject_metadata) as large_objects,
       (select count(*) from pg_proc where pronamespace='public'::regnamespace) as public_routines,
       (select jsonb_object_agg(nspname, n) from (
         select nspname, count(c.oid) n from pg_namespace s
         left join pg_class c on c.relnamespace=s.oid and relkind in ('r','p','m','v','f','S')
         where nspname !~ '^pg_' and nspname <> 'information_schema' group by nspname
       ) inventory) as relations_by_schema,
       to_regclass('supabase_migrations.schema_migrations') is not null as history,
       to_regnamespace('asl_social') is not null as social,
       to_regnamespace('asl_private') is not null as private;
