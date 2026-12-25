# Mobile Supabase backend

Only `absurd-social-lab-mobile` (`oqmigiosrpxesyonafgv`, eu-west-1) is in scope. This repository owns its migration history. Use the [mobile setup](../ROADMAP.md#configure-the-mobile-project) and [approval checklist](PREFLIGHT.md). Never target the website, export production data, transfer sessions or attach prior collections. The original Samsung login used a different project.

The two Phase 3B.7 migrations and the Phase 4 owner lookup are deployed and verified. Only `asl_social` was added to the Data API. Public signup is disabled. See [current settings and acceptance results](PREFLIGHT.md#applied-state).

The [fourth migration and portrait function](PREFLIGHT.md#portrait-rollout--25-december-2026) are deployed. The two-member hosted suites passed on 25 December. The disposable runner includes a synthetic Storage metadata table and rehearses restoration of the portrait reference. It does not back up image bytes.

Run the server-only checks from `supabase/functions/portrait` with Deno 2 using `deno lint`, `deno check index.ts` and `deno test`. The two-user test intercepts the SDK requests and exercises real JPEG decoding without network permission. Expo lint and TypeScript cover the app separately.

## Database contract

Apply these versioned migrations in order, each in a transaction.

1. [Characters](migrations/20261217002320_characters.sql) creates two new schemas, a validator, an update trigger function and `asl_social.characters`. Creation fails on a namespace collision. Only a display name is needed. A user can have multiple characters with distinct, case-insensitive names. Different accounts can reuse a name. Optional introduction and JSON attributes follow the editor's types and lengths. Omit unused keys. The portrait path starts null and only the validated portrait flow can attach a photo.
2. [Dispatches](migrations/20261217002321_dispatches.sql) creates `asl_social.dispatches`. Supply the character UUID and 1–500 characters of nonblank content. Mood is optional, up to 40 characters. Indexes support author, owner and community queries ordered by descending creation time and UUID. Use the last pair as a cursor for equal timestamps.
3. [Owner lookup](migrations/20261223222000_my_character_ids.sql) adds the no-argument `asl_social.my_character_ids()` function. It returns a UUID array of the current permanent member’s private and shared characters. An empty collection returns an empty array.
4. [Portraits](migrations/20261225170000_portraits.sql) denies direct client access to the private bucket. Its server-only routines handle reservations, conditional attachment and cleanup. The Edge Function checks member access before calling those routines.

5. [Community interactions](migrations/20261225190000_interactions.sql) is staged behind the [hosted acceptance gate](PREFLIGHT.md#interaction-rollout--25-december-2026--pending-approval). It adds unique character likes, single-level replies, visibility and ownership checks, a batched counts RPC and a desired-state like RPC. The disposable runner tests withdrawal, cascades and restore. With `ASL_TEST_REST=1` it also runs the two-way interaction checks with synthetic identities, concurrent likes and chronological reply pages.

Characters and dispatches use database-generated UUIDs, statement timestamps and a trigger for `updated_at`. Only the database sets identity and timestamps. The SQL spelling of the design's published state is `community`. Both records start `private`. For an already published character, a single explicit **Publish** action should save and publish an ordinary dispatch without a second prompt. If publication fails, retain the draft. Character publication and consent to import are separate decisions. Imported records stay private by default. Hiding a character immediately hides its published dispatches from other users. Republishing the character reveals previously published dispatches again. Warn before republishing. A hidden author's published dispatch must be made private before or while editing it.

The 500-character limit is a provisional product setting. Change the composer, database constraint and boundary tests together when adjusting it. Keep the community feed chronological and support multiple characters with optional attributes and a free choice of portraits, including real photographs, animals and fiction. Normal is optional.

The Auth identity is private. Both tables default `owner_id` to `auth.uid()`. Characters reference `auth.users(id)`. The additional private owner column in dispatches allows a composite foreign key to match the character's exact `(owner_id, id)` pair without a privileged function. A foreign character UUID cannot satisfy that constraint for the caller. Deleting a character cascades to its dispatches. Deleting an Auth account cascades to all its characters. Never delete a member account as local cleanup.

### Access through the Data API

- Both tables enable RLS. A restrictive policy requires a subject and an explicit false [anonymous flag](https://supabase.com/docs/guides/auth/jwt-fields). Missing claims fail closed. Verify the project's signed-in users receive this claim, especially if a token hook customizes it.
- Only `authenticated` receives client grants. `anon` has no schema access. Owners can read their own private and published rows. Other members can read a community character and only community dispatches whose parent is also community-visible. For the shared feed, filter both visibilities even for the current owner's rows.
- INSERT allows presentation fields only, plus the author on a dispatch. UPDATE checks ownership of both old and new records. Column grants prevent setting owners, changing IDs or timestamps, attaching arbitrary media or reassigning an author. DELETE is owner-only. An unauthorized edit or delete may affect zero rows. Verify returned IDs or counts before treating it as success.
- Use explicit SELECT and RETURNING lists. Wildcards request the protected owner column and fail. For characters select `id,display_name,introduction,attributes,portrait_path,visibility,created_at,updated_at`. For dispatches select `id,character_id,content,mood,visibility,created_at,updated_at`. No email, credentials or account preferences belong here. Do not expose `asl_private` or grant clients table-wide access.
- Restore via `client.schema('asl_social').rpc('my_character_ids')` and fetch safe character fields by ID. The exposed function runs as the invoker. Its private helper runs as `asl_character_reader`, a non-login role without RLS bypass. The reader can select only `id` and `owner_id` from characters. Both the helper and its RLS policy restrict results to `auth.uid()` and an explicit false anonymous flag. Only authenticated clients have EXECUTE. The [SQL function bodies](https://www.postgresql.org/docs/17/sql-createfunction.html) resolve names at creation with an empty search path. Members have no schema usage on `asl_private`. Only character portraits support photo uploads. Blocking, reporting and import jobs remain future work.

## Reproduce the local checks

From the repository root, use a non-root account with PostgreSQL 17 binaries on PATH, including `initdb`, `pg_ctl`, `psql`, `createdb`, `pg_dump` and `pg_restore`.

```sh
bash supabase/tests/run-local.sh
```

The runner also rehearses the [empty-table reversal](tests/rollback.sql) after the first and second migrations, refusing populated tables and unexpected dependencies. For the extended synthetic checks, use Node 24, Python 3, GnuPG, PostgreSQL 17 and PostgREST on PATH. Set `ASL_TEST_AUTH` to the absolute path of a verified Supabase Auth release binary with its matching `migrations/` alongside it.

```sh
ASL_TEST_GPG=1 ASL_TEST_REST=1 ASL_TEST_AUTH=/absolute/path/to/auth bash supabase/tests/run-local.sh
```

These options exercise a disposable GnuPG key, the [repository](../src/services/social.ts) over a private PostgREST socket and [password recovery verification](tests/auth_restore.py) on loopback with synthetic data. Auth needs the GPG option. No SMTP or project credentials are needed. Never supply real data. The runner discards the cluster and key on exit. See [mobile failure handling](RECOVERY.md) for deployment incidents.

The runner creates a new temporary cluster accessible by a private Unix socket, with TCP disabled. It installs [synthetic roles and Auth helpers](tests/fixture.sql), applies each migration separately and runs [authorization checks](tests/authorization.sql) as the client roles. The test transaction rolls back. The runner then saves a populated logical backup, restores it into a second database, checks attribution and privacy, and removes its temporary cluster. Never run the fixtures or test SQL on any remote database.

PostgreSQL 17.12 passed the following checks locally.

| Scenario | Verified outcome |
| --- | --- |
| Permissions | RLS enabled on both tables, no direct Auth reads, no access to owner columns or table truncation. |
| Account A | Multiple characters, name-only creation, draft defaults, valid attributes, content bounds, server timestamps and owner edits. |
| Publication | Direct publication on insert denied. Publishing through a private parent denied. Hiding the parent hides its community dispatch. |
| Guest or incomplete claims | Signed-out reads denied. Anonymous Auth sessions and missing claims could not read the tested rows. |
| Account B | Only A's published pair visible. Column checks also deny reading account IDs from those visible rows. Cross-account edits and deletes affected zero rows. Posting via either of A's authors failed. Same name across owners allowed. |
| Deletion and restoration | Owner deletion, character and synthetic account cascades, preservation of B and a populated restore passed. |

These checks exercise actual PostgreSQL privileges, constraints and RLS with simulated request claims. They do not test hosted JWT verification, PostgREST, Supabase-specific hooks, project role inheritance or mobile networking.

## Deployment

Use the [mobile preflight](PREFLIGHT.md) for the exact target, hashes, approval steps, API exposure and acceptance suite. Remote changes need explicit permission. The third migration creates its own restricted database role. Do not include external role files, website history, seeds, uploads or account migrations.

## Permanent import mapping · design only

Do not upload anything as part of applying these migrations. Import requires a separate private mapping table and authorized transaction before any import writes begin. The beta creates new records only.

1. **Consent and scope.** Reverify the project and user, then open only their authenticated local collection. Exclude guest keys, photos and backups. Show selected characters, dispatches, portrait choices and destination. Require an explicit upload decision and separate publication consent. Do not infer consent from login or a previous account's choice.
2. **Stable source.** Persist a random collection UUID once in account-scoped metadata before the first network call. Keep it through edits, retries and backup restores. Preserve each original character slug and dispatch number as text. Never reconstruct IDs from a renamed character. Assign a new collection UUID to an intentionally new collection. If the mapping identity is lost, reconcile with the user before sending anything.
3. **Exactly one mapping per source.** Within each project use a private unique key `(owner_id, collection_uuid, kind, local_id)`. Store destination UUID, approved source revision or digest and status. Uniquely bind each destination per kind. Derive owner from Auth and verify the collection belongs to that user. Serialize competing requests for a key. Allocate the permanent UUID and create its mapping and row in one transaction. Replays return the original UUID, including after a lost response. Keep deletion markers. Changed input, name conflicts and unmatched backups require review, never a blind second insert.
4. **Preserve authors.** Import characters first. For each dispatch resolve `personaId` using the same account and collection's character map, then verify the destination owner. Stop on missing authors. Neither slugs nor numeric strings are database UUIDs. Keep source dates and estimated-date flags as private provenance. Leave preferences local.
5. **Recover safely.** Persist per-item progress. Pause on logout, identity change or revoked consent. Ignore late responses outside the original scope. Reverify before resuming, reconcile unknown commits and keep local snapshots and photos intact. Retry only missing work. Future portraits require a private bucket, verified ownership, resumable object reservations and separate attachment policies. Rollback may remove only unchanged private data created by that job. Any local schema change needs migration and restoration tests.
