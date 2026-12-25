# Phase 3B · Characters and conversations in the cloud

Use only the independent mobile project `absurd-social-lab-mobile` (`oqmigiosrpxesyonafgv`). The website, its production database and its Auth accounts are outside this work. Do not connect to, export or migrate them. A new mobile login opens a distinct scope even when an email matches. Keep prior local records and sessions in place.

## Closed beta

[Phase 3B.5](ROADMAP.md#phase-3b5--local-recovery-rehearsal-and-repository--23-december-2026) prepared the cloud repository and verified it on a disposable database. [Preflight](supabase/PREFLIGHT.md) records the independent mobile deployments. Require explicit permission before deployment, API changes and temporary hosted test writes. Phase 3B.7 passed two-account hosted authorization. The signed-in app now uses the mobile database. Guest data remains local. Use login, private character creation, explicit community publication and a chronological feed in the existing screens. Limit media uploads to explicitly selected character portraits. Avoid paid services and bulk import.

## What people share

Use Supabase Auth as the only account identity. Skip a public account profile table. People introduce themselves through characters, and publishing one character should not reveal a list of the owner's other characters. Leave account email, credentials, theme and active character out of social records. If preferences later need sync, use a separate owner-only table keyed by user ID.

The audience for published content is signed-in community members. Guests keep their existing local collection. Both characters and dispatches start private. Each requires intentional publication. Making a character private hides its dispatches from others immediately. Show the effect on previously published material before republishing a character. Future replies must respect parent visibility. When blocking is added, a block in either direction must hide both accounts' content from one another across characters. Observation never grants access.

In the current SQL the two visibility values are `private` and `community`. References to public visibility below mean community access by signed-in members only. Accounts are provisioned by an administrator. Public registration is disabled.

## Minimal relational model

Use a dedicated social schema. The following are design constraints, not migration SQL. Use UUID primary keys assigned by the database, non-null server timestamps in UTC (`timestamptz`), immutable creation times and a database-maintained `updated_at`. Only the server may set IDs, ownership and timestamps. All fields are required unless optional below.

| Relation | Fields and constraints | Relationships and indexes |
| --- | --- | --- |
| `characters` | `id`, `owner_id` defaulting to `auth.uid()`, `display_name` trimmed and nonblank (1–48), optional `portrait_path`, `introduction` (up to 180) and `attributes`, `visibility` (private or public), `created_at`, `updated_at` | Many per account. `owner_id` references `auth.users(id)` on delete cascade. Index `(owner_id, id)`. Unique normalized display name per owner using trimmed, case-insensitive comparison, with no global name reservation. |
| `dispatches` | `id`, immutable `character_id`, nonblank `content` (1–500), optional `mood` (up to 40), `visibility`, `created_at`, `updated_at` | `character_id` references `characters(id)` on delete cascade. Index `(character_id, created_at DESC, id DESC)` and partial public feed index `(created_at DESC, id DESC)` for public rows. |

Use an optional bounded JSON object for attributes. Validate keys, types and lengths against the character form. Allow free text for species, occupation, ability, weakness, alignment, mission and backstory, plus a list of tags. A name alone is valid. Do not copy arbitrary snapshot fields into public JSON. Keep legacy fields locally unless the user previews and elects to share them.

Resolve each author's current name and photo by character ID. Query the shared feed with public dispatch and public character filters, including for the viewer's own content. Order by descending creation time then ID. Fetch the next page strictly before the last pair, with a bounded page size. Keep private drafts in a separate owner view. No popularity ordering.

### Later relationships

| Relation | Keys, deletion and authorization |
| --- | --- |
| `observations` | Composite primary key `(observer_character_id, observed_character_id)`, both character FKs with cascade, plus creation time and reverse index. Disallow self-edges. Only the observer's owner may list, create or remove the edge. Require a visible target on insert. Remove affected edges on block. |
| `replies` | UUID ID, dispatch and author character FKs with cascade, optional parent reply, text and timestamps. A composite FK from `(dispatch_id, parent_id)` to unique `(dispatch_id, id)` keeps threads together. Keep parent links immutable and require an existing parent. Use tombstones for ordinary parent removal and cascade for hard deletion of a subtree. Index dispatch, parent, time and ID together, plus author ID. Require thread and author visibility, and ownership of the replying character for writes. Never allow a hidden parent to reveal its contents through descendants. |
| `blocks` | Private composite key `(blocker_id, blocked_id)`, both Auth user FKs with cascade, creation time, reverse index and no self-block. Resolve the target from a character on the server. Only the blocker manages their list through an owner-scoped operation. Never return account IDs or the reverse list. |
| `reports` | Private UUID ID, reporter Auth FK, one character, dispatch or reply target FK, reason, timestamps and moderation state. Require exactly one target at submission. Use nullable FKs with set-null on deletion, retain a restricted case record under an approved retention policy and index reporter, target and open cases by time. Derive reporter from Auth. Accept reports for visible content through a narrow operation. Only authorized moderation staff can read or change cases. |

Before enabling deletion, preview cascading effects and define retention for replies by other people. Account deletion must coordinate storage cleanup first. Never delete an Auth user to clear local mobile data.

## Authorization independent of the UI

Enable RLS before any exposure. Revoke broad table and function privileges from public, anonymous and authenticated roles first. Grant only the operations and columns needed by signed-in users. Deny anonymous access and require a non-null `auth.uid()` in every policy. Exclude anonymous Auth sessions if enabled in the mobile project. Never trust an owner claim, route guard, editable user metadata or a client-supplied path. Keep privileged keys out of every client.

Define `owns(c)` as the stored character owner equaling the current Auth user. Define `visible(c)` as ownership or public visibility with no block in either direction. Apply both definitions inside the database. Keep account linkage private by withholding SELECT on `owner_id` and avoiding table-wide SELECT, wildcard projections and owner-based filters in the client. The deployed zero-argument `asl_social.my_character_ids()` returns the authenticated caller’s character UUIDs through a private helper. The helper is owned by a non-login role limited to two columns and subject to its own owner-only RLS policy. No caller can supply a target account.

| Operation | Characters | Dispatches |
| --- | --- | --- |
| SELECT using | `visible(row)` | Own author, or public dispatch with a visible public author and no block. |
| INSERT with check | Stored owner equals caller, private initial visibility, no arbitrary portrait reference. | Caller owns the existing author and initial visibility is private. |
| UPDATE using and with check | Require ownership before and after the write. Allow only presentation fields and visibility. | Require ownership of the author before and after. Grant changes only to content, mood and visibility. Publishing requires a public author. |
| DELETE using | Only the owner. | Only the author's owner. |

Restrict INSERT columns too. Deny identity changes and reparenting even between two characters of the same owner. Use separate server-validated portrait attachment. Apply the same predicates to feeds, joins, counts, replies, object reads and any future realtime subscriptions. Avoid permissive policies that combine with OR to defeat blocks. Default to invoker rights for views and functions. If a private ownership or block lookup requires elevated privileges to avoid recursive RLS, use a non-exposed schema, a minimally privileged function owner, empty search path, fully qualified names, explicit EXECUTE grants and caller identity from Auth. Return only the required decision.

### Portraits

The [25 December deployment](supabase/PREFLIGHT.md#portrait-rollout--25-december-2026) confines all object operations to a server function. Direct Storage access by clients is denied. The function checks the verified caller's ownership before reserving any path and uses member RLS to authorize each read. Guest and historical files are excluded. Two-member hosted acceptance passed. Physical device acceptance remains open.

Use a private bucket. Generate immutable object names such as `<character UUID>/<random UUID>.jpg` without email or account IDs. Storage INSERT must check the bucket, canonical path, authenticated ownership of that character and a server-issued upload reservation. Limit bytes, validate the actual image, strip metadata and reject overwrite or move. Bind the path only after verifying the object, uploader and character. Restrict pending reads to the owner. Allow readers to download only the current attached portrait of a visible character. Deny broad listing. Prefer authenticated reads so new blocks take effect immediately. Invalidate local caches when identity or visibility changes.

Replace by uploading first, then switching the reference transactionally. Queue removal of the prior object only after commit. Capture paths before cascades and retry cleanup through the Storage API. Only authorized cleanup may delete detached objects. Never delete a still-referenced portrait.

## Future optional import from a mobile collection only

Excluded from the beta. Website identities, historical project scopes and guest collections are never sources.

1. **Ask first.** Reverify the session and bind the job to this project, user and collection. Exclude guest keys, guest photos, backups, credentials and preferences. Show selected characters, dispatches, images and field visibility. Require explicit upload consent. Default imported material to private and ask separately before publishing.
2. **Preserve identity.** Current character IDs are name-derived slugs and dispatch IDs are local numeric strings. Neither is globally unique. Retain the original IDs locally and in a private import map. Preserve a valid source UUID as the server ID only through a trusted import operation after collision and ownership checks. Otherwise allocate a new UUID. Never attach by matching a name or an existing UUID alone.
3. **Make retries safe.** Persist a random source collection UUID once per local account collection before upload. Maintain a private unique server mapping on `(owner_id, source_collection_id, kind, local_id)` with destination UUID, source revision or digest and job status. Scope it to the project. Insert the mapping and row atomically, serialize competing retries, and return the prior destination on exact replay. Keep a deletion marker to prevent accidental resurrection. Stop for review on conflicting revisions or duplicate names. A fresh installation without the source identity must reconcile before retrying.
4. **Import in order.** Validate fields and author links. Import private characters, then portraits with resumable reservations, then dispatches using the mapped character IDs. Recheck ownership on every batch and attachment. Preserve source dates and estimated-date flags as private provenance. Use server publication rules to prevent forged feed order.
5. **Recover safely.** Pause on identity change, token failure, revoked consent or interrupted network. Ignore stale responses and resume only after the same account is verified. Record per-item outcomes and reconcile uncertain completions by mapping. Keep local snapshots and photos intact throughout. Offer retry or rollback of unchanged private rows and unattached objects created by this job only. Never undo someone else's edits or delete original data. Any local schema change requires an explicit migration and restoration tests.

## Approval and test gate

Use the verified mobile project for approved hosted beta tests. Test the current two-table scope first. Defer the tests for imports, media, blocks and replies until those features exist. Test through the API with anonymous, A and B identities plus two characters for A. Assert results and unchanged database state for denied requests. Include forged owners, reassigned authors, guessed IDs, private parent joins, hidden columns, owner-only edits, same-name characters across accounts, simultaneous import retries, interrupted photo uploads, logout mid-import, both directions of blocking, hidden reports, object listing and deletion cascades. Verify stable pagination at equal timestamps and no guest upload. Review grants and RLS before enabling any mobile writes.

Relevant Supabase guidance covers [Auth user references](https://supabase.com/docs/guides/auth/managing-user-data), [row policies and private functions](https://supabase.com/docs/guides/database/postgres/row-level-security), [column privileges](https://supabase.com/docs/guides/database/postgres/column-level-security) and [Storage policies](https://supabase.com/docs/guides/storage/security/access-control).
