# Phase 3B deployment preflight

**NO-GO · 23 December 2026.** The [local rehearsal](../ROADMAP.md#phase-3b5--local-recovery-rehearsal-and-repository--23-december-2026) passed with synthetic accounts. Both migration hashes still match. The [18 December hosted preview](../ROADMAP.md#phase-3b3--hosted-inspection--18-december-2026) is historical. The shared project still needs a verified [production recovery point](RECOVERY.md), website owner coordination, approved staging and a fresh preflight before deployment approval.

## Phase 3B.2 review · 17 December 2026

**Hold deployment.** The target is `dqqrpojcdogfrxcygier`. The app and website point to this project. A read-only Auth settings request returned HTTP 200 with a matching project reference header. No management connection was available. CLI 3.6.0 reported `AccessTokenRequiredError` on the hosted preview. There is no hosted migration plan to approve yet.

## Evidence and risk

| Area | Finding |
| --- | --- |
| Foundation | Local commit `beceb0a` contains only the two migrations, their local tests and the foundation README. The reviewed SQL is unchanged. No embedded keys, existing website table references, drops, resets, grants to anonymous clients or privileged functions were found in the migrations. The test fixtures are restricted to a disposable database. |
| Compatibility | PostgreSQL 16.16 applied both migrations separately. Local RLS, validation, account isolation, cascades and database restore passed. Test identities and Auth helpers were synthetic. No live database authorization or mobile integration was tested. |
| Website | No migration directory or SQL files were found in the sibling checkout. That leaves hosted history and actual table use unknown. Separate schemas reduce name conflicts. Existing policies, role inheritance, DDL hooks, custom token hooks, publications, Auth deletion, backups and outages can still affect both apps. |
| Hosted inventory | Existing schemas, website relations, server version, role memberships, grants, exposed schemas, history, unused timestamps, backup coverage and recovery window remain unknown. The absence of a local history or a missing API route cannot establish a clean project. |
| Account boundaries | Both migrations enable RLS. Restrictive member policies require a subject and an explicit false [anonymous claim](https://supabase.com/docs/guides/auth/jwt-fields). Ordinary anonymous-key access lacks schema usage. Verify actual signed-in tokens and inherited permissions before release. Archiving or deleting an Auth user affects both products. Hard deletion cascades through mobile characters and dispatches. |
| Ownership | The account comes from Auth. A composite foreign key requires dispatch and character ownership to match. Neither owner IDs, authorship, timestamps nor portrait paths can be reassigned by clients. Portrait paths must be null. Both internal functions run with invoker rights and an empty search path. The validator has a narrow EXECUTE grant for the table check. Its schema has no client USAGE. |
| Column privacy | The tables revoke broad client grants and list allowed columns explicitly. RLS controls rows. Inherited table SELECT would defeat [column-level restrictions](https://supabase.com/docs/guides/database/postgres/column-level-security). Audit effective column privileges, grants to parent roles, views, callable functions and replication paths. Do not expose an alternate account lookup. |
| Shared project decision | Keep the existing identity source if the checks below pass. If grants, change ownership, incompatible history or recovery requirements cannot be separated safely, prefer an isolated staging project or branch with approval. A second permanent project introduces distinct identities and sessions and requires a separate identity plan. No new project has been created. |

### Local REST findings

An isolated PostgREST 16.8 server used a non-inheriting gateway and synthetic claims on local PostgreSQL. Account B could read A's two community rows with explicit safe projections. Private rows were hidden. Direct, wildcard and aliased owner reads returned HTTP 403 (42501) on both tables. Signed-out requests returned 401. B's updates returned zero rows and inserting through A's character returned 409 (23503). SQL tests also denied owner filters, joins, whole-row JSON and RETURNING.

**Feed constraint.** Both `dispatches?select=id,characters(owner_id)` and `dispatches?select=id,characters(display_name)` returned 403. The composite relationship needs the hidden column for its join. An embedded denial alone does not demonstrate column privacy. Keep explicit direct owner checks. Two separate local REST requests with the full allowed projections returned 200 and resolved the correct author. For the future feed fetch dispatches and then the distinct characters by public character ID in one batched second request. Apply community filters on both and omit rows whose author is no longer visible. Do not widen grants. Verify hosted behavior during acceptance.

## Operator checks before any deployment

1. Open the [target dashboard](https://supabase.com/dashboard/project/dqqrpojcdogfrxcygier). Confirm project reference and environment with the website owner. In **SQL Editor → New query**, run only [preflight.sql](preflight.sql). It starts a read-only transaction, lists catalog metadata and ends with rollback. It was checked before and after the local migrations. Never run files under `tests/` in SQL Editor. Keep output private.
2. Check both schema existence flags are false. Identify every website schema, table and view with the owner. Confirm PostgreSQL compatibility with the tested version, `auth.users(id)`, `auth.uid()`, `auth.jwt()`, UUID support and migration role privileges. Check that `anon` and `authenticated` exist without superuser, owner or BYPASSRLS powers. Inspect role inheritance, default grants, DDL triggers and any all-table publications. Review any exposed routines or views that can read protected columns. Stop on any collision or unexpected access. A role missing from the result is not a pass.
3. In **Database → Backups**, record the last successful recoverable backup, retention, recovery owner and restore procedure. Check **Point in Time** availability and earliest/latest restorable times. Verify recovery in an approved isolated environment. If managed backups are unavailable, require a current verified encrypted logical backup with scope and restore instructions before proceeding. [Database backups](https://supabase.com/docs/guides/platform/backups) do not restore Storage object bytes. Preserve website assets separately.
4. In **Integrations → Data API → Settings**, record the enabled state, **Exposed schemas** and extra search path. Confirm neither new schema is listed. Do not change settings during preflight. Review project-specific policy hooks and effective API grants.
5. From a checkout containing the coordinated migration history and reviewed files, use a trusted interactive terminal. No global CLI was found here. A temporary installation verified CLI 3.6.0 and its help. These commands pin that version. Complete login in the browser or local terminal only. Do not paste credentials into chat or put them in the command line.

```bash
export PROJECT_REF=dqqrpojcdogfrxcygier
npx supabase@3.6.0 --version
npx supabase@3.6.0 login
npx supabase@3.6.0 backups list --remote="$PROJECT_REF"
npx supabase@3.6.0 migration list --remote="$PROJECT_REF"
npx supabase@3.6.0 db push --remote="$PROJECT_REF" --skip-vault --dry-run
```

Compare every applied version to the canonical migration files. If shared history is absent from this checkout, obtain it from the project owner. Do not use history repair, reset, forced inclusion or a manual SQL deployment. If the hosted project uses a different migration system, agree on a single deployment authority first.

**Expected pending set, confirmed only against an empty disposable local history.** No roles or seeds were listed. Vault updates were skipped.

| Order | File | SHA-256 |
| --- | --- | --- |
| 1 | [Characters](migrations/20261217002320_characters.sql) | `0157956d123f500c89de991f49ec13dab4a7289f926d587a3958b0b5a82d038e` |
| 2 | [Dispatches](migrations/20261217002321_dispatches.sql) | `a9909b28ba206b9ebc822771859f67a752d1637f995a4a7d78bb497a59f35a5c` |

The first file owns both namespaces, the character key and the timestamp trigger function. The second requires all three. Check hashes, target and dry-run output immediately before applying. Require exactly these files in this order. A history difference, name conflict, any extra operation, missing backup or ambiguous target stops the release. Coordinate a single operator and a quiet window. The Auth foreign key may briefly contend with other database operations.

## Only after explicit deployment approval

First rehearse with approval on an isolated staging target. For this shared target, repeat the checks above and require approval for this exact project and file set. In a human terminal with automatic confirmation disabled, inspect the CLI's printed plan before confirming. The following commands were **not** run against the project.

```bash
unset SUPABASE_YES
npx supabase@3.6.0 db push --remote=dqqrpojcdogfrxcygier --skip-vault
npx supabase@3.6.0 migration list --remote=dqqrpojcdogfrxcygier
```

Check both applied versions and rerun the metadata query. Verify RLS is on both tables, `anon` has no access, and neither client role has SELECT, INSERT or UPDATE on either `owner_id`. Check the policies in **Database → Policies**. PUBLIC and inherited grants must not expand the explicit authenticated column lists. No new views, RPCs or Realtime publications should expose the records.

**Data API exposure requires separate approval.** In **Integrations → Data API → Settings → Exposed schemas**, preserve the original list and order including its default schema. Append only `asl_social`. Never add `asl_private` to exposed schemas or extra search paths. Keep the extra search path, website schemas, Auth settings and website redirects unchanged. If the API is disabled or dashboard defaults would broaden grants, stop. Save only after reviewing the diff. Reopen settings and verify the list. Use `Accept-Profile: asl_social` for reads and `Content-Profile: asl_social` for mutations. Check website sign-in and existing reads before and after with its owner.

**Recovery.** Follow the [migration-specific rollback procedure](RECOVERY.md#migration-specific-rollback). Stop writes, contain exposure and reconcile history with the actual catalog. The procedure distinguishes partial application, confirmed empty tables and existing or uncertain content. A full database restore would also affect the website and Auth.

## Hosted acceptance after separate authorization

[tests/hosted.py](tests/hosted.py) is an opt-in Python 3 suite, syntax-checked only. It is restricted to this exact project and uses the mobile `.env.local` public settings, two normal sign-ins and direct REST requests. It has no privileged connection. Use a private interactive terminal and dedicated confirmed email/password users with no concurrent edits. Sessions may affect other logins under a single-session policy. The temporary published records will be visible to members.

```bash
python3 supabase/tests/hosted.py --approved dqqrpojcdogfrxcygier
```

Enter the displayed run marker, then each test email and password at the hidden prompts. No test accounts are created. The suite checks distinct identities, private defaults, B's inability to read A's private dispatch even on a published parent, A's publication and B's read, denial of cross-account edits, ownership changes, posting and portrait mutation, anonymous denial and protected owner projections. It verifies deletion of A's test character and cascade while B's records remain intact. A zero-row write counts as denied only with an unchanged owner reread.

The suite uses unique `ASL-QA-<random>-A/B` labels and deletes only its exact character UUID and matching label after checking linked dispatches. It signs out the test sessions locally. After a timeout, interruption or unexpected result, inspect both labels using those accounts. Check record IDs, timestamps and child rows before any manually approved deletion. Never delete accounts or use a prefix-wide cleanup. Stop on a privacy or authorization failure.

Allow roughly 45–90 minutes for an authorized inspection, dry run and staged verification if access, backups and test accounts are ready. Resolving a shared history mismatch, restore rehearsal or separate environment can take longer. Do not start mobile integration until the hosted acceptance evidence is reviewed.
