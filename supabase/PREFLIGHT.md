# Independent mobile deployment

**23 December 2026 · Phase 3B.7 deployed and hosted authorization passed.** The only target is [absurd-social-lab-mobile](https://supabase.com/dashboard/project/oqmigiosrpxesyonafgv), reference `oqmigiosrpxesyonafgv`, eu-west-1. The CLI labels its main environment production. The website project is permanently excluded. No production exports, account transfers, paid upgrades, website checks or shared history.

## Applied state

The operator disabled public signup, verified password login remained enabled and confirmation required, then applied the first two hash-checked files below. Local and hosted versions matched. A catalog audit confirmed both RLS flags, the restrictive members-only policies, selected column grants only for authenticated members, no protected owner column access, no anonymous access, no client usage of `asl_private` and no social publications. The API now exposes `public, graphql_public, asl_social` in that order. The extra search path remains `public, extensions`.

Two disposable confirmed accounts passed password login and the hosted suite using ordinary member tokens. Each could read the other’s published author and dispatch. Private reads and edits failed in both directions. Anonymous reads, owner projections, ownership changes, reparenting, foreign posting, cross-account edits and deletes and portrait mutation were denied. Hiding an author withdrew the post. Cleanup left zero test users, identities, sessions, characters and dispatches. Do not rerun deployment or test writes without approval.

The separately approved Phase 4 dry run listed only the third migration. After deployment, all three versions matched. The hosted catalog confirmed zero arguments and UUID array results for both functions. The API wrapper is invoker-only. Its private helper has a dedicated non-login owner with no RLS bypass, no schema CREATE and SELECT on just the two required columns. Neither client role has membership in that role. The API schema list did not change. Both hosted members received exactly their own IDs before and after publication. Anonymous requests and attempts to pass the other member’s account ID failed.

## Evidence before first deployment

| Check | Result |
| --- | --- |
| Identity | Management listing matched the name, ref, creation date and healthy state. A GET to the mobile Auth settings endpoint with the project's publishable key returned 200 and a matching project reference header. The ignored mobile environment and CLI link now point here. Always pass the reference explicitly. |
| Database | PostgreSQL 17.12. Read-only inspection found zero Auth users, identities, sessions, refresh tokens and MFA factors. Zero Storage buckets and objects, Realtime messages, large objects and Vault secrets. No RLS-filtered source tables. Only managed schemas and an empty public schema, no public routines, social namespaces or migration history. Platform tables are expected. |
| Permissions | The migration role `postgres` can create schemas and reference the Auth UUID primary key. UUID generation, `auth.uid()` and `auth.jwt()` exist. Both client roles lack superuser, RLS bypass, memberships, database CREATE and Auth user reads. Six DDL hooks, no all-table publication or custom Auth user triggers. Recheck effective permissions after DDL. |
| Data API | Enabled. Exposed schemas in order are `public, graphql_public`. Extra search path is `public, extensions`. No social schemas in either. A read-only configuration diff with the proposed list showed exactly one declared change, appending `asl_social`. |
| Auth | Email enabled, confirmation required, registration open and no additional redirect URLs. Registration was disabled during deployment. A published row is visible to every permanent signed-in member. |
| Preview | Supabase CLI 3.6.0 listed no applied versions. The remote dry run listed exactly the first two files below, no seeds or roles, Vault skipped. The isolated PostgreSQL 17.12, PostgREST 16.8 and synthetic Auth rehearsals passed at checkpoint `b12f20e`. |

## Initial checks for historical reference

Run from the mobile root with authenticated CLI access. Sign in privately if necessary. Keep tokens, keys, credentials and links out of logs. For the first deployment only, require zero counts, an empty RLS-filtered list, no custom application relations and absent social schemas and history in [check-empty.sql](check-empty.sql). Stop on any discrepancy. Review [catalog permissions](preflight.sql) on this same project. Never run fixture SQL remotely.

```sh
npx supabase@3.6.0 db query --remote=oqmigiosrpxesyonafgv --read-only --file supabase/check-empty.sql
sha256sum supabase/migrations/*.sql
npx supabase@3.6.0 migration list --remote=oqmigiosrpxesyonafgv
npx supabase@3.6.0 db push --remote=oqmigiosrpxesyonafgv --skip-vault --dry-run
```

| Order | File | SHA-256 |
| --- | --- | --- |
| 1 | [Characters](migrations/20261217002320_characters.sql) | `0157956d123f500c89de991f49ec13dab4a7289f926d587a3958b0b5a82d038e` |
| 2 | [Dispatches](migrations/20261217002321_dispatches.sql) | `a9909b28ba206b9ebc822771859f67a752d1637f995a4a7d78bb497a59f35a5c` |
| 3 | [Caller character IDs](migrations/20261223222000_my_character_ids.sql) | `9fe27ca3f93dcdff1acde8701f997453defdf10022b7756d3856e57244d11630` |

## Only after explicit approval

1. Confirm the target and file set again. Apply using the [migration workflow](https://supabase.com/docs/guides/deployment/database-migrations). Inspect the history after the command. Do not reset, repair history, apply fixtures or bypass failures.

   ```sh
   unset SUPABASE_YES
   npx supabase@3.6.0 db push --remote=oqmigiosrpxesyonafgv --skip-vault
   npx supabase@3.6.0 migration list --remote=oqmigiosrpxesyonafgv
   ```

2. Check both tables have RLS, restrictive member policies and only the [reviewed grants](README.md#access-through-the-data-api). Verify no anonymous access, no table-wide SELECT, no owner column privileges, no client usage of `asl_private` and no social publications. Stop on any broader access.
3. With authorization for [Data API exposure](https://supabase.com/docs/guides/api/using-custom-schemas), append only `asl_social` to **Data API → Settings → Exposed schemas**. Preserve existing order, defaults and extra search path. Do not copy broad grant examples. Never expose `asl_private`. Verify settings after saving. No other setting changes without approval.
4. With test-write approval, exercise two distinct confirmed mobile test accounts through normal password login and the publishable key. The authorization and cleanup checks passed with local PostgREST and synthetic identities. Hosted execution passed during Phase 3B.7. The interactive [hosted suite](tests/hosted.py) prompts privately and creates temporary community data. It does not provision accounts.

   ```sh
   python3 supabase/tests/hosted.py --approved oqmigiosrpxesyonafgv
   ```

5. Expect disjoint caller ID lists, rejected account arguments, private defaults, hidden drafts, member reads after publication, denied anonymous and cross-account operations, protected owner columns, foreign author denial, hidden posts after withdrawal and isolated cleanup. Check records after denied writes. The suite deletes only exact labeled test pairs and signs out its sessions. Review uncertain results by UUID and marker. No broad deletion. Only remove disposable test accounts when explicitly authorized.
6. On failure stop the rollout and follow [recovery](RECOVERY.md). Connect the app only after hosted authorization passes. Then test fresh login, new private characters, publication, feed order, account switching and unchanged guest data. Report live, simulated, bundle and device results separately.

The composite author join requires the protected owner column in PostgREST. The [repository](../src/services/social.ts) uses two reads with explicit projections, first a page of dispatches then a batch of distinct authors. Keep community filters on both and omit unavailable authors. Never grant access to owner IDs to simplify a query.
