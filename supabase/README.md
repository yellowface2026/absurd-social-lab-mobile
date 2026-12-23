# Phase 3B.1 · Mobile database foundation

Prepared for the existing shared Supabase project. No remote changes or uploads have been made. The mobile app still uses local collections and live Supabase Auth. The owner confirmed email/password login on a physical Samsung device only. See the [verification record](../ROADMAP.md#verification-record) and [longer-term design](../PHASE_3B.md).

## Database contract

Apply these versioned migrations in order, each in a transaction.

1. [Characters](migrations/20261217002320_characters.sql) creates two new schemas, a validator, an update trigger function and `asl_social.characters`. Creation fails on a namespace collision. Only a display name is needed. A user can have multiple characters with distinct, case-insensitive names. Different accounts can reuse a name. Optional introduction and JSON attributes follow the editor's types and lengths. Omit unused keys. The portrait path stays null until a separately reviewed Storage flow handles it.
2. [Dispatches](migrations/20261217002321_dispatches.sql) creates `asl_social.dispatches`. Supply the character UUID and 1–500 characters of nonblank content. Mood is optional, up to 40 characters. Indexes support author, owner and community queries ordered by descending creation time and UUID. Use the last pair as a cursor for equal timestamps.

Both use database-generated UUIDs, statement timestamps and a trigger for `updated_at`. Only the database sets identity and timestamps. The SQL spelling of the design's published state is `community`. Both records start `private`. For an already published character, a single explicit **Publish** action should save and publish an ordinary dispatch without a second prompt. If publication fails, retain the draft. Character publication and consent to import are separate decisions. Imported records stay private by default. Hiding a character immediately hides its published dispatches from other users. Republishing the character reveals previously published dispatches again. Warn before republishing. A hidden author's published dispatch must be made private before or while editing it.

The 500-character limit is a provisional product setting. Change the composer, database constraint and boundary tests together when adjusting it. Keep the community feed chronological and support multiple characters with optional attributes and a free choice of portraits, including real photographs, animals and fiction. Normal is optional.

The Auth identity is private. Both tables default `owner_id` to `auth.uid()`. Characters reference `auth.users(id)`. The additional private owner column in dispatches allows a composite foreign key to match the character's exact `(owner_id, id)` pair without a privileged function. A foreign character UUID cannot satisfy that constraint for the caller. Deleting a character cascades to its dispatches. Deleting an Auth account cascades to all its characters. Never delete a shared Auth account as mobile cleanup.

### Access through the Data API

- Both tables enable RLS. A restrictive policy requires a subject and an explicit false [anonymous flag](https://supabase.com/docs/guides/auth/jwt-fields). Missing claims fail closed. Verify the project's signed-in users receive this claim, especially if a token hook customizes it.
- Only `authenticated` receives client grants. `anon` has no schema access. Owners can read their own private and published rows. Other members can read a community character and only community dispatches whose parent is also community-visible. For the shared feed, filter both visibilities even for the current owner's rows.
- INSERT allows presentation fields only, plus the author on a dispatch. UPDATE checks ownership of both old and new records. Column grants prevent setting owners, changing IDs or timestamps, attaching arbitrary media or reassigning an author. DELETE is owner-only. An unauthorized edit or delete may affect zero rows. Verify returned IDs or counts before treating it as success.
- Use explicit SELECT and RETURNING lists. Wildcards request the protected owner column and fail. For characters select `id,display_name,introduction,attributes,portrait_path,visibility,created_at,updated_at`. For dispatches select `id,character_id,content,mood,visibility,created_at,updated_at`. No email, credentials or account preferences belong here. Do not expose `asl_private` or grant clients table-wide access.
- The next integration needs a way to list the caller's own characters separately from community results. Prefer a reviewed caller-scoped query returning safe fields. Never expose the owner column to solve this UI problem. Blocking, replies, reporting, media uploads and import jobs remain future work.

## Reproduce the local checks

From the repository root, use a non-root account with PostgreSQL 16 binaries on PATH, including `initdb`, `pg_ctl`, `psql`, `createdb`, `pg_dump` and `pg_restore`.

```sh
bash supabase/tests/run-local.sh
```

The runner also rehearses the [empty-table reversal](tests/rollback.sql) after each migration, refusing populated tables and unexpected dependencies. For the extended synthetic checks, use Node 24, Python 3, GnuPG, PostgreSQL 17 and PostgREST on PATH. Set `ASL_TEST_AUTH` to the absolute path of a verified Supabase Auth release binary with its matching `migrations/` alongside it.

```sh
ASL_TEST_GPG=1 ASL_TEST_REST=1 ASL_TEST_AUTH=/absolute/path/to/auth bash supabase/tests/run-local.sh
```

These options exercise a disposable GnuPG key, the [repository](../src/services/social.ts) over a private PostgREST socket and [password recovery verification](tests/auth_restore.py) on loopback with synthetic data. Auth needs the GPG option. No SMTP or project credentials are needed. Never supply real data. The runner discards the cluster and key on exit. Production recovery still requires the [separate runbook](RECOVERY.md).

The runner creates a new temporary cluster accessible by a private Unix socket, with TCP disabled. It installs [synthetic roles and Auth helpers](tests/fixture.sql), applies each migration separately and runs [authorization checks](tests/authorization.sql) as the client roles. The test transaction rolls back. The runner then saves a populated logical backup, restores it into a second database, checks attribution and privacy, and removes its temporary cluster. Never run the fixtures or test SQL in the shared project.

PostgreSQL 16.16 passed the following checks locally.

| Scenario | Verified outcome |
| --- | --- |
| Permissions | RLS enabled on both tables, no direct Auth reads, no access to owner columns or table truncation. |
| Account A | Multiple characters, name-only creation, draft defaults, valid attributes, content bounds, server timestamps and owner edits. |
| Publication | Direct publication on insert denied. Publishing through a private parent denied. Hiding the parent hides its community dispatch. |
| Guest or incomplete claims | Signed-out reads denied. Anonymous Auth sessions and missing claims could not read the tested rows. |
| Account B | Only A's published pair visible. Column checks also deny reading account IDs from those visible rows. Cross-account edits and deletes affected zero rows. Posting via either of A's authors failed. Same name across owners allowed. |
| Deletion and restoration | Owner deletion, character and synthetic account cascades, preservation of B and a populated restore passed. |

These checks exercise actual PostgreSQL privileges, constraints and RLS with simulated request claims. They do not test hosted JWT verification, PostgREST, Supabase-specific hooks, project role inheritance or mobile networking.

## Deployment runbook for later approval

Use the [Supabase CLI v3 migration workflow](https://supabase.com/docs/guides/deployment/database-migrations) from the approved checkout containing the shared project's complete migration history. The commands below were checked against CLI 3.6.0. This mobile directory contains only two new migrations. It does not establish the website's migration history. A local preview cannot certify the hosted plan.

1. Review the migrations and run the local checks. With the project owner, verify a recoverable backup, the target project reference and the next free migration timestamps. Use the same project as mobile Auth. Confirm that `asl_social` and `asl_private` are unused, no default grants or hooks would expose private columns, and neither schema is already exposed. For a read-only namespace check use `select to_regnamespace('asl_social'), to_regnamespace('asl_private')`. Both should be null.
2. Include only the two migration SQL files alongside the approved migration history. Never include fixtures. If there are conflicting names, versions, a different history or later applied migrations, stop and coordinate the sequence before deployment. Never reset the shared project or mark unapplied migrations as applied.
3. After approval, sign into the CLI interactively. Set `PROJECT_REF` to the verified project reference locally. Use an approved staging target first. Inspect the printed target, history and [dry run](https://supabase.com/docs/reference/cli/supabase-db-push).

```sh
supabase login
supabase migration list --remote="${PROJECT_REF:?Set the verified project reference}"
supabase db push --remote="${PROJECT_REF:?}" --skip-vault --dry-run
```

4. Proceed only if the preview shows exactly the characters migration followed by dispatches, no other pending changes, and the owner has authorized this target. Apply interactively and verify both versions.

```sh
supabase db push --remote="${PROJECT_REF:?}" --skip-vault
supabase migration list --remote="${PROJECT_REF:?}"
```

5. Confirm RLS, column grants, schema permissions and the two tables before enabling access. With separate approval, append only `asl_social` to the existing [Data API exposed schemas](https://supabase.com/docs/guides/api/using-custom-schemas). Preserve website settings. Never expose `asl_private`. Use the publishable key with normal user sessions. Keep CLI login and database secrets out of the application.
6. In staging, repeat the table above with two real test accounts through the Data API. Confirm both allowed and denied outcomes, including hidden owner columns, an anonymous request and rereading unchanged data after rejected writes. Only then consider the separately approved shared deployment and mobile integration. If a step fails, keep mobile local. Inspect migration history before retrying. Restrict access to the new schema if necessary and use a reviewed forward correction. Do not drop populated tables.

## Permanent import mapping · design only

Do not upload anything as part of applying these migrations. Import requires a separate private mapping table and authorized transaction before app writes begin.

1. **Consent and scope.** Reverify the project and user, then open only their authenticated local collection. Exclude guest keys, photos and backups. Show selected characters, dispatches, portrait choices and destination. Require an explicit upload decision and separate publication consent. Do not infer consent from login or a previous account's choice.
2. **Stable source.** Persist a random collection UUID once in account-scoped metadata before the first network call. Keep it through edits, retries and backup restores. Preserve each original character slug and dispatch number as text. Never reconstruct IDs from a renamed character. Assign a new collection UUID to an intentionally new collection. If the mapping identity is lost, reconcile with the user before sending anything.
3. **Exactly one mapping per source.** Within each project use a private unique key `(owner_id, collection_uuid, kind, local_id)`. Store destination UUID, approved source revision or digest and status. Uniquely bind each destination per kind. Derive owner from Auth and verify the collection belongs to that user. Serialize competing requests for a key. Allocate the permanent UUID and create its mapping and row in one transaction. Replays return the original UUID, including after a lost response. Keep deletion markers. Changed input, name conflicts and unmatched backups require review, never a blind second insert.
4. **Preserve authors.** Import characters first. For each dispatch resolve `personaId` using the same account and collection's character map, then verify the destination owner. Stop on missing authors. Neither slugs nor numeric strings are database UUIDs. Keep source dates and estimated-date flags as private provenance. Leave preferences local.
5. **Recover safely.** Persist per-item progress. Pause on logout, identity change or revoked consent. Ignore late responses outside the original scope. Reverify before resuming, reconcile unknown commits and keep local snapshots and photos intact. Retry only missing work. Future portraits require a private bucket, verified ownership, resumable object reservations and separate attachment policies. Rollback may remove only unchanged private data created by that job. Any local schema change needs migration and restoration tests.
