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

## Portrait rollout · 25 December 2026

The read-only migration history matched the three deployed versions. The mobile Auth endpoint reported signup disabled, email enabled and confirmation required. The database had one confirmed member, existing social data, zero buckets and zero object policies. **Do not rerun the empty-project procedure.** The owner subsequently approved this rollout and two temporary hosted test accounts. The dry run listed only [20261225170000_portraits.sql](migrations/20261225170000_portraits.sql) with SHA-256 `51e4be7261a3248d9183275604e4e7e8e6b9d7459bff93974b1cb363eebb9e86`.

### Access review

| Request | Enforcement |
| --- | --- |
| Direct Storage access | Private bucket `asl-portraits`. A restrictive policy on `storage.objects` rejects direct access by `anon` and `authenticated` even alongside a broad permissive policy. No client list, read, sign, insert, overwrite, move or delete policy. |
| Profile and feed | [The Edge Function](functions/portrait/handler.ts) verifies the user through mobile Auth, then queries the character using the member token and normal RLS. Only a matching current path is readable. The function returns uncached bytes. No public or signed URL. |
| Upload or removal | The member's zero-argument owner lookup must include the character. The function checks the expected photo and audience. It decodes a bounded JPEG and re-encodes pixels without metadata. Server-only operations use the default managed secret key. Keep it entirely out of the app, local environment and logs. |
| Attachment | Only the service can reserve an immutable character UUID and random UUID path. The function uploads without overwrite. SQL compares the current reference and visibility and checks object metadata. The transaction consumes a valid reservation and queues the old path. Client grants on characters remain unchanged. |
| Cleanup | A dedicated non-login trigger role can manage only the private queue. Cascades also enqueue detached paths. On successful writes the function removes up to ten retired objects via the Storage API and acknowledges successful calls. Interrupted reservations expire in 15 minutes. A later successful change is needed for retry. |

### Deployment and acceptance record

The CLI applied only version `20261225170000` on the explicitly pinned mobile project. The four versions matched. A catalog audit confirmed RLS on both social tables, the private queue and Storage objects. The only object policy is restrictive for all client operations. Neither client role has private schema usage, membership in the queue role, access to the queue, owner column reads, direct portrait writes or execution of the four service-only routines.

The mobile Storage API created `asl-portraits` as private, with 2,097,152 maximum bytes and only `image/jpeg`. The CLI deployed only `portrait` using `--remote=oqmigiosrpxesyonafgv --use-api`. Version 1 was active with its import map and JWT verification enabled. The [function](functions/portrait/handler.ts) uses the default [managed environment keys](https://supabase.com/docs/guides/functions/secrets). A signed-out request returned 401. No changes were made to Auth configuration or exposed schemas.

Two disposable accounts were confirmed without email. Both suites used ordinary password sign-ins and the mobile publishable key. Only provisioning, independent Storage inventory checks and account cleanup used administrative access.

- The [social suite](tests/hosted.py) passed private defaults, caller-only recovery, mutual publication, protected columns, cross-account isolation, withdrawal, author integrity and scoped cleanup.
- The [portrait suite](tests/hosted_portraits.py) passed in both directions. It rejected malformed JPEGs, guest and private reads, foreign replacement and removal, direct client reservations, uploads, overwrites, listings, downloads, foreign deletion and stale changes. Members could read the current community photo. The previous path stopped working after replacement. Making the character private withdrew access. Removal cleared the reference.
- During this run independent fresh logins decoded the current JPEG after each upload. Separate Storage API checks found only the new object after replacement and none after removal. The signed-in app controls were enabled after both suites passed.

The exported app also passed a live two-member browser check with synthetic gallery images and a feed scoped to the test character. After logout and cleanup, read-only counts matched the original one user, one identity, one session, one character and two dispatches. No test accounts, objects, portrait references or cleanup entries remained. The final dry run was empty and public signup remained disabled. Physical Samsung verification is still open.

### Future checks

Do not repeat provisioning or writes without approval. Use only dedicated confirmed mobile test accounts, a private terminal, Python 3 and Pillow. Run the existing suite above and `python3 supabase/tests/hosted_portraits.py --approved oqmigiosrpxesyonafgv`. Both temporarily share synthetic content. Verify cleanup by exact test markers, object paths and queue state. On failure disable the app controls, preserve references and investigate before further changes. Disabling controls alone does not revoke server access. Never expose the bucket or delete unrelated data.

## Interaction rollout · 25 December 2026 · pending approval

The CLI identified **absurd-social-lab-mobile** (`oqmigiosrpxesyonafgv`). History matched the four deployed versions and the dry run listed only [20261225190000_interactions.sql](migrations/20261225190000_interactions.sql). SHA-256 `fa7e4ad2923edfdb6dd537f95241884faa7b42b6f485ddbf6a95525dede4a2f2`. No seeds, roles or Vault changes. The public mobile Auth settings still showed registration disabled, email login enabled and confirmation required. No hosted interaction writes or deployment in this review.

### Security review

- Two additive tables in the existing API schema. No changes to existing rows, Auth settings, Storage, schema exposure, memberships, publications or existing policies. The new foreign keys can briefly lock their parent tables during deployment. Deletes cascade from the dispatch and participating character. Visibility changes preserve rows.
- RLS is restrictive for every operation. Permanent members must see a community dispatch, its shared author and the shared participant. This also applies when the viewer owns a private record. Both reads and counts lose the interaction on withdrawal. Republishing can expose the interaction again. Members can resolve visible likes to shared characters through the API. No account IDs or ownership links are stored in either interaction table.
- Separate INSERT and DELETE policies require `my_character_ids()` membership. No update, timestamp, reply ID or reassignment grants. The like key is the dispatch and character pair. The invoker RPC sets the desired state and reads fresh counts. A denied delete can return zero rows. The client treats a missing confirmation as failure.
- Review [RLS](https://supabase.com/docs/guides/database/postgres/row-level-security), [Data API grants](https://supabase.com/docs/guides/api/securing-your-api) and [function privileges](https://supabase.com/docs/guides/database/functions). All four new functions are invokers with empty search paths. The two visibility helpers are bound in the private schema. Existing character and dispatch policies apply inside them. Future blocking must also restrict viewer and participant access, counts and portraits in both directions. Reply UUIDs support later reporting. No blocking or reporting data added.

### Approved operator sequence

1. Obtain explicit deployment and test-write approval. Recheck the target, file hashes, history and dry run above. Record aggregate baseline counts of users, identities, sessions, characters and dispatches. Do not copy data or rerun the empty-project procedure.
2. Apply only the reviewed version with the pinned push command above. Verify five matching versions, an empty dry run and all true values from `npx supabase@3.6.0 db query --remote=oqmigiosrpxesyonafgv --read-only --file supabase/check-interactions.sql`. Check the policy definitions against the migration and confirm public registration is still disabled. Stop on drift.
3. With authorization for two disposable confirmed mobile members, run `python3 supabase/tests/hosted.py --approved oqmigiosrpxesyonafgv --interactions` in a private terminal. No registration email. Use only temporary credentials. The two-way test includes concurrent likes, impersonation, read and count isolation, reply deletion and visibility restoration. Its synthetic content is briefly visible to members.
4. The suite removes its labeled records and ends its sessions. Remove only the two newly provisioned disposable accounts by verified ID and marker. Independently verify no fixture rows, identities or sessions remain and compare aggregate counts. Investigate discrepancies without deleting unrelated data.
5. Enable `interactionsEnabled` only after hosted authorization passes. Re-run checks and export a fresh Android bundle. On failure keep the controls disabled and follow [recovery](RECOVERY.md). Disabling controls does not revoke server access. Seek separate incident approval before changing grants or applying a forward fix. Preserve populated tables and migration history.
