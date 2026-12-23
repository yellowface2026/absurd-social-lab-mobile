# Absurd Social Lab mobile roadmap

## Normal is optional.

This is a low-pressure, conversation-first social app. People can introduce themselves through photos, memes, illustrations, fictional characters, abstract images or their everyday selves. Animal images are one possibility. Humor and fiction are optional. A character needs only a name. The profile draws on game introductions without points, combat, ranks or compulsory attributes.

Absurd Social Lab is the internal project name. The provisional display name lives in `app.json` under `expo.name`. The app reads it through `src/constants/brand.ts`. Preserve the project slug, stable URL scheme, storage namespaces and application IDs when changing the display name.

## Phase 3A · Accounts and authentication

The mobile client implements email registration, password login, device logout, session restoration and refresh, private account settings, protected routes and PKCE confirmation. The owner verified live email/password login on a physical Samsung Android device. The mobile app makes no social database or cloud storage calls.

Phase 2 remains available within each collection. It includes multiple characters, switching in the profile and composer, editable introductions and attributes, portraits, chronological text dispatches with moods, and Sunflower Yellow, Black and White and Jungle Green themes. The feed resolves each author's current name and photo by character ID.

### Verification record

On 17 December 2026, local checkpoint `b65bc4e` followed Phase 3A (`ecd9292`) and Phase 2 (`3fdafba`). It changed only the package manifest and lockfile. Expo went from 58.1.3 to 58.1.4, @expo/ui from 58.1.2 to 58.2.0, expo-router from 58.1.0 to 58.1.1 and react-native-worklets from 0.13.0 to 0.13.3. SDK 58 remains in use.

| Evidence | Outcome |
| --- | --- |
| Automated checks | Node 24.14.0 passed all 22 tests, including nine synthetic Auth and isolation tests. Expo lint and TypeScript passed. The online dependency check was current and Expo Doctor passed 20/20. |
| Development startup | Metro started on localhost. The web page and both platform manifests returned HTTP 200. |
| Production exports | `npx expo export --platform all` generated Android and iOS Hermes bundles and web client and server output in a temporary directory. No native binary was built, installed or signed. |
| Production web app | An isolated headless Chromium-based browser exercised the exported app. Guest creation, editing, switching authors in both screens, portrait selection, replacement and removal, dispatch and mood, all themes, reload and explicit backup and recovery of a synthetic damaged collection passed. A separate export without configuration opened guest mode and showed setup guidance. |
| Browser with simulated Auth | The real client and screens used intercepted responses. Login, authenticated identity, guarded routes, reverified reload, failed verification and retry, refresh, denied refresh, local logout, Back, A → B → A and unchanged guest data passed. Also checked malformed email, wrong password, interrupted login, pending signup, empty callback and a synthetic web S256 PKCE exchange. These were temporary browser checks outside the committed test suite. |
| Live Supabase service | Both public settings in ignored `.env.local` matched the website and were present in all three bundles. A read-only request to the project's public Auth settings returned HTTP 200. Email was enabled, registration allowed and automatic email confirmation off. |
| Physical Samsung Android | The owner successfully signed in using email and password with a real Supabase account. OS version, client and build were not recorded. This confirms login only. |
| Physical iOS | Unverified. |

**Open acceptance work.** The remaining manual checks include account display, restart persistence, encrypted storage, refresh, logout, protected navigation, account and guest isolation, registration, confirmation links, errors and Phase 2 regressions. The public settings response does not verify the redirect allowlist, email template or delivery. This checkout has no `expo-dev-client` dependency or `eas.json`. Check the actual installed build before relying on native links. Record only OS, client, build, pass or fail and redacted symptoms.

### Account boundaries

- A private Supabase Auth user may have multiple characters. Characters and dispatches have no email or credential fields. Only Account settings displays the account email and its confirmation status.
- Signed-out users can log in, register or explicitly continue as guests. When configuration is absent, the app opens in guest mode with a setup notice. Anyone with device access can open the shared guest collection.
- Each verified project host and user ID has a separate local collection, including its theme, active character, dispatches, backups and portrait paths. On an identity change the app unmounts the previous screens and drafts before loading another collection. Signing in never assigns or uploads guest data. Logging out retains the account collection for its next login on this installation.
- `src/auth` owns the Supabase client, session verification, encrypted native adapter, access rules and PKCE support. Expo Router guards the lab, authentication screens and account route in `src/app/_layout.tsx`. Login and confirmation events lead to the home screen after verification. The lab provider handles character data only. See [storage notes](src/services/README.md).
- On startup the client restores the session, checks expiry and validates the user with Supabase before opening local account data. A failed verification blocks access with retry and logout options. Automatic refresh follows native foreground state. An expired session must refresh or be verified again. Late responses from a previous identity are ignored.

### Connect a development project

1. Confirm the existing website's Supabase project is suitable for development. It uses public URL and publishable key settings, server-side sessions and a web confirmation route. Sharing the project shares Auth accounts and email settings. Use a development project if changes could affect production. Do not copy website cookies, callbacks or server credentials.
2. In the mobile root run `cp -n .env.example .env.local` and edit the ignored file locally. From the project's Connect dialog or Settings → API Keys, use the HTTPS project origin for `EXPO_PUBLIC_SUPABASE_URL` and the publishable key for `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. The client accepts the modern publishable format only. Leave the committed template blank. Expo inlines public variables into the bundle, so never put privileged credentials in these files or in client code.
3. In Authentication → Sign In / Providers → Email, verify the Email provider and new signups are allowed for testing. Keep Confirm email enabled. Use a confirmed test account for the first login. Login does not require the email callback.
4. In Authentication → URL Configuration → Redirect URLs, check for `absurdsociallabmobile://auth/confirm`. Preserve the existing website entry `http://localhost:3000/auth/confirm` and Site URL. A separate Expo web build needs its own exact origin plus `/auth/confirm` for registration. Mobile always uses the app scheme. If an entry is missing, record the issue for the project owner. An unlisted redirect may fall back to the project's Site URL.
5. In Authentication → Email Templates → Confirm signup, check that the mobile email link uses the Supabase-generated `{{ .ConfirmationURL }}`. A website-only template hardcoded to its own token-hash verification route may intercept mobile confirmations. Coordinate any edits with the website owner. If the website needs its current custom flow, use a separate development project or a conditional template that uses the generated link only when `{{ .RedirectTo }}` is the mobile redirect. Never disable confirmation to work around routing.
6. Supabase's default mail service restricts recipients to project team addresses and rate limits delivery. Check the email address, spam folder, project Auth logs and SMTP settings. Use an approved test address or an already approved SMTP setup. No dashboard changes were made by the mobile implementation.
7. With Node 24, install the locked packages using `npm ci` on a fresh checkout. Run `npx expo start --clear` after configuring the environment or changing the display name. Use an installed native build containing the current modules and URL scheme. Rebuild stale development clients. Expo Go does not register this custom scheme. Do not use a website localhost callback for mobile.

### Email confirmation behavior

Registration with a returned session triggers verification. Registration without a session displays a pending message unless the server explicitly reports a confirmed email. An existing address can produce a deliberately ambiguous response. A pending message cannot guarantee delivery or a new account. Confirmed email and active login are separate states.

Open the latest email on the installation that initiated signup. Supabase verifies the email and redirects with a short-lived, single-use authorization code. The app exchanges it using the locally stored PKCE verifier. It never trusts a user ID, token or return destination from a link. If the link opened elsewhere or the code expired, try password login after confirmation. A link alone never unlocks the collection.

### Security and limitations

Native auth records, including PKCE state, use Expo Crypto AES-256-GCM. SecureStore holds a device-bound key and AsyncStorage holds authenticated ciphertext so large tokens need no plaintext fallback. The web client uses Supabase's browser storage and relies on a trusted web origin. Protect it from injected scripts. Passwords are transient form inputs only. Device logout uses local scope and requests revocation of this session. Server revocation can fail offline. Other devices remain signed in.

Guest records, character snapshots and local images are unencrypted. Per-account paths and route guards provide separation inside the app. They cannot protect data from someone with direct filesystem, browser storage or debugger access. Storage eviction, device reset or uninstall can lose local data. Web tabs can overwrite concurrent edits to the same collection. Authenticated startup requires network verification. Custom schemes can be claimed by other apps. Evaluate verified universal links and Android App Links before production.

## Manual verification

Run `npm test`, `npx expo lint`, `npx tsc --noEmit` and `npx expo-doctor`. For a live browser check, run `npx expo start --clear` and press **w**. Use the same browser profile and origin for each step. For each native platform repeat on one installation, recording client, build and OS. Do not uninstall, clear storage or share credentials or confirmation links.

1. **Login.** If in guest mode, open Settings → Exit guest mode. Use Log in with existing confirmed account A. Open Settings → Account settings and privately check the correct account and confirmation status. Open Characters, create a uniquely named test character, then Write a dispatch → Add to feed. This saves locally. Set a distinctive theme and portrait.
2. **Restore.** Wait for saves to finish, force-close the app and reopen online. Verify the same account, character, dispatch, portrait and theme without signing in again.
3. **Logout.** Use Settings → Account settings → Log out. Try Back and direct navigation to `/account`, `/feed` and `/create` while signed out. Verify the account email and collection remain inaccessible.
4. **Account isolation.** Log in as confirmed account B. Check Feed and Characters for absence of A's test content and drafts. Create a distinct B marker. Log out and return to A. Check that A's content is intact and B's marker is absent.
5. **Guest protection.** Log out, choose Continue as guest, verify earlier guest records and absence of A and B markers. Create a guest marker if needed, exit guest mode, sign in again and verify it was never imported. Check it remains after returning to guest mode.
6. **Registration.** First verify the installed native build opens a harmless `absurdsociallabmobile://auth/confirm` link with no parameters while signed out. Expect “Could not finish sign-in” because the link contains no code. If it does not open the correct app, stop before signup. Check the redirect and template above. Use one approved unused address once, expect Check your email and no account access. Open the latest message on the initiating installation. Verify the resulting account, then log out and test password login. If the exchange fails but login works, record confirmation and callback separately.
7. **Errors.** Check malformed email, one incorrect password attempt and an offline login. Background across expiry, resume online and verify refresh. Repeat offline and check that expired data is blocked. Restore connectivity and retry. For a missing-settings test use a separate launch with both public variables unset and `EXPO_NO_DOTENV=1 npx expo start --clear`. Expect guest access, setup notices and no account access. Keep the existing environment file intact.

### Phase 2 regression checklist within a guest or account collection

Run separately on iOS and Android. Record the OS, client and build, and any failures.

- [ ] Start the app. Open a fresh collection and confirm Sunflower Yellow and an empty feed.
- [ ] Open Characters and create a character using only a name. Verify the initial avatar, creation date and absence of blank attribute rows.
- [ ] Edit the character. Add an introduction, traits, mission, and backstory. Save, reopen and clear one optional field. Confirm a duplicate name is rejected.
- [ ] Choose a custom portrait. Cancel once, then select a large photo and save. Check orientation and framing. If access is denied, verify the existing portrait is unchanged and the editor still works.
- [ ] Write a dispatch with a mood. Confirm it appears once on the profile and in Feed. Rename the author and verify the existing dispatch updates.
- [ ] Switch to Black and White, then Jungle Green. Check headers, labels and contrast.
- [ ] Add a second character, write a different dispatch and switch authors from both Characters and Create. Leave the first character active.
- [ ] Completely close the app after saving. Keep the installed app and its data.
- [ ] Reopen the same installation. Check the theme and active character before changing anything.
- [ ] Verify both characters, all saved attributes, dates, dispatches, moods and portraits. Check author attribution and absence of duplicates.
- [ ] Replace the photo, save and relaunch. Check the profile and feed. Cancel an edit, then remove the portrait, save and relaunch again. Confirm the initial returns and the other character is unaffected.

## Phase 3B and later

The [database and migration proposal](PHASE_3B.md) covers private Auth identity, multiple characters, public visibility, chronological dispatches, observations, replies, blocking, reporting, Storage and database-enforced ownership. The proposed initial audience is signed-in members. Current local IDs include slugs and numeric strings. Use private, retry-safe mappings and explicit consent for selected authenticated records. Never upload guest data automatically. No backend has been provisioned by this work.

Phase 3B.1 (`beceb0a`) covers local SQL and authorization tests for characters and dispatches. Community visibility is limited to authenticated members. Phase 3B.2 (`af18847`) added the [deployment preflight](supabase/PREFLIGHT.md), catalog query, ignore rules and two-account acceptance script. The local PostgreSQL 16.16 and PostgREST 16.8 results are recorded there.

### Phase 3B.3 · Hosted inspection · 18 December 2026

**NO-GO for production.** Supabase CLI 3.6.0 verified management access to `dqqrpojcdogfrxcygier` with the local credential store available. This resolves the earlier authentication blocker. The CLI identified the shared target as production. No recoverable backup was verified.

| Read-only check | Result |
| --- | --- |
| Catalog | PostgreSQL 17.6 reported a read-only transaction. Across nine non-system schemas, `auth` had 27 tables, `storage` 10, `realtime` 3, `vault` one table and one view, and `extensions` two views. `graphql`, `graphql_public`, `pgbouncer` and `public` had no tables or views. Neither `asl_social` nor `asl_private` existed. |
| Permissions | `postgres` can create schemas and reference the UUID primary key `auth.users(id)`. UUID generation, `auth.uid()` and `auth.jwt()` are available. Neither `anon` nor `authenticated` has role memberships, superuser status, RLS bypass, schema creation or SELECT on any `auth.users` column. Both receive broad default grants in `public`. Keep the dedicated schemas and explicit grants. Six enabled DDL event triggers were present. The sole publication, `supabase_realtime`, does not publish all tables. |
| Data API | A configuration preview confirmed the API is enabled. Exposed schemas in order are `public`, `graphql_public`. The extra search path is `public`, `extensions`. Neither proposed schema appears in either list. |
| History and preview | `supabase_migrations.schema_migrations` was absent and the CLI listed no remote versions. This cannot rule out manual changes. Both local SHA-256 hashes matched the preflight. The hosted dry run listed only `20261217002320_characters.sql` followed by `20261217002321_dispatches.sql`, with no roles or seeds and Vault skipped. |
| Recovery | `backups list` returned an empty list and no physical recovery window. WAL-G was enabled and point-in-time recovery was disabled. No successful backup timestamp, retention period or tested restore was established. |

The verified preview command was `npx supabase@3.6.0 db push --remote=dqqrpojcdogfrxcygier --skip-vault --dry-run`. No migration, remote setting change, user data upload or hosted acceptance write occurred.

Node 24 passed all 22 tests. Expo lint, TypeScript and Expo Doctor (20/20) passed. The hosted acceptance script was syntax-checked only. No new bundle, browser or physical device checks were run.

### Phase 3B.4 · Recovery review · 20 December 2026

**NO-GO.** Started at clean `33e5f99`, which already recorded Phase 3B.3. CLI 3.6.0 still had management access. The shared project is on Free. The backup listing returned no entries or physical recovery window. PITR was off. No usable recovery point or retention period is established.

Read-only presence checks confirmed Auth users and identities. The website uses shared Auth. Storage buckets, objects, Vault entries and MFA factors returned no rows in those checks. Both migration hashes still match the [preflight](supabase/PREFLIGHT.md). The earlier PostgreSQL 16 synthetic restore does not establish recovery of hosted PostgreSQL 17.6 or Auth.

Expo lint and TypeScript passed. This documentation-only review reused the previous 22/22 application tests and 20/20 Doctor results. No new mock, browser, bundle, live sign-in or physical device tests were run.

### Phase 3B.5 · Local recovery rehearsal and repository · 23 December 2026

**Production remains on hold.** Started at clean `4188ceb`, one commit ahead of the local tracking ref. Both migration hashes still match the [preflight](supabase/PREFLIGHT.md). No production connection, export, deployment, API change or hosted acceptance test today. The website and existing collections are unchanged.

- **Host.** About 713 GiB free under home and 45 GiB in temporary storage. The 7.5 GiB machine reached full swap. No GnuPG recipient was available. Encrypted scratch space, protected swap, network isolation and a matching managed restore environment remain unverified. Temporary tools allowed small sequential tests.
- **Local services.** [Synthetic rehearsal](supabase/README.md#reproduce-the-local-checks) passed on PostgreSQL 17.12 with GnuPG 2.4.4. Restored a populated social archive and checked author links and privacy. Separately restored encrypted Auth data on Supabase Auth 2.200.0 with a fresh signing key. User and identity links, confirmation, password hash and session and refresh-token counts matched. Both migrations applied against restored Auth. Original synthetic password login and user verification passed. Transactional reversal checks covered the first migration alone and both together, rejecting populated tables and unexpected dependencies. Hosted versions, project settings, migration history and website sessions remain untested.
- **Repository.** [Character and dispatch operations](src/services/social.ts) passed through PostgREST 16.8 with two synthetic members. Private creation, separate publication, denied cross-account changes, current authors, chronological paging and hiding published posts with their author passed. No app wiring, uploads, imports or owner lookup. Before integration, provide a verified account-bound client and abort on scope changes. Listing all owned characters still needs a reviewed database operation.
- **Automated and mock checks.** Node 24.14.0 passed 28 tests including six new repository tests. Expo lint and TypeScript passed. Expo Doctor passed 19/20 and requested SDK 58 patches for Expo, @expo/ui, expo-linking, expo-router and expo-splash-screen. Dependencies unchanged. No new browser, bundle, live service or physical device checks.

**Next step.** Verify protected storage, key custody, isolation and recovery targets with Joy, then request approval for one [encrypted production capture and isolated rehearsal](supabase/RECOVERY.md). Confirm website sign-in on the isolated copy. After recovery acceptance, coordinate migration ownership and staging, refresh the hosted preview and request separate migration approval. Data API exposure and hosted two-account writes require their own approval.

### Later work

Later explore replies, conversations, image dispatches, Observe relationships and discovery without popularity ranking.
