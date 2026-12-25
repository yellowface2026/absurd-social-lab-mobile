# Absurd Social Lab mobile roadmap

## Normal is optional.

This is a low-pressure, conversation-first social app. People can introduce themselves through photos, memes, illustrations, fictional characters, abstract images or their everyday selves. Animal images are one possibility. Humor and fiction are optional. A character needs only a name. The profile draws on game introductions without points, combat, ranks or compulsory attributes.

Absurd Social Lab is the internal project name. The provisional display name lives in `app.json` under `expo.name`. The app reads it through `src/constants/brand.ts`. Preserve the project slug, stable URL scheme, storage namespaces and application IDs when changing the display name.

## Independent mobile backend

The mobile beta has its own Supabase project, **absurd-social-lab-mobile** (`oqmigiosrpxesyonafgv`, eu-west-1). Only that project supplies mobile Auth and the community database. Leave the website and its production project untouched. No exports, website account migration, account matching, session transfer, automatic portrait uploads or reassignment of local data. A person using the same email still needs a fresh mobile account. Previous installations and bundles can retain the old URL. Use a fresh mobile bundle before testing.

Phase 3B.5 checkpoint `b12f20e` passed 28 Node tests, Expo lint, TypeScript and the isolated PostgreSQL 17.12, PostgREST and synthetic Auth rehearsals. Expo Doctor reported five SDK 58 patch gaps (19/20). [Mobile preflight](supabase/PREFLIGHT.md) records independent target verification, migration checks and the approval boundary. See [Phase 3B.7 and Phase 4](#phase-3b7-and-phase-4) for the initial deployment and [25 December](#android-closed-beta--25-december-2026) for the latest results.

## Android closed beta · 25 December 2026

**The closed beta is targeted for 30 December.** Checkpoint `6ccf28d` preserves the previously staged mobile login, server-owned character list, privacy controls and feed. The mobile portrait deployment passed two-account hosted verification after checkpoint `aa7f928`. Photo controls are enabled in the updated app. The owner confirmed portrait upload on a physical Samsung on 25 December. Distribution and the rest of device acceptance remain open.

### Likes and conversations · local checkpoint

Started from clean portrait release `6138c2c`. **Deployment approval is pending.** The app keeps `interactionsEnabled` off until [hosted authorization and cleanup](supabase/PREFLIGHT.md#interaction-rollout--25-december-2026--pending-approval) pass. Existing member feeds and guest collections remain available. No dependency, snapshot, website or account migration.

- Tap the heart to like or unlike as the currently selected shared character. The count changes immediately and rolls back on failure. The server confirms the final count. Each character has its own heart even within one account. A private selection can read conversations without sending its ID as an actor.
- Tap the reply count to open the original dispatch and oldest-first replies. Each reply shows the current character name, portrait or initial, and local timestamp. Replies accept up to 500 characters. Owners can confirm deletion of their own replies. A draft belongs to this screen and author only. A failed send keeps the text while the screen stays open.
- [Migration five](supabase/migrations/20261225190000_interactions.sql) adds `dispatch_likes` with a composite primary key and `replies` with stable UUIDs and a time/ID paging index. Foreign keys cascade on deletion. Both tables enforce RLS, restrict author writes to server-confirmed owners and check the dispatch, its author and participant visibility even for owners. Two invoker RPCs set the desired like state and batch visible counts. No exposed account IDs.
- Refresh or reopen Feed or Conversation for changes from other devices. Previously displayed content may remain until refresh. Republishing can restore eligible interactions. After an uncertain response refresh before resending. Conversation pages contain 20 replies. After posting or deleting, the first page reloads. No offline queue, realtime subscription, nested replies, notifications, messaging, ranking, blocking or reporting in this stage.

| Interaction checks on 25 December | Result |
| --- | --- |
| App and mocks | Node 24.14.0 passed 49 tests. Expo lint and TypeScript passed. Expo Doctor passed 20/20. Tests include rollback, repeated taps, switch isolation, bounded counts, reply cursors and uncertain responses. |
| Disposable services | PostgreSQL 17.12 and PostgREST 16.8 passed the grant audit, RLS tests, concurrent two-client likes, author switching, reply pages, cross-account denials, withdrawal, restoration and deletion cascades. The new two-way hosted interaction checks ran on synthetic identities and a local socket. |
| Browser simulation | An isolated export with the feature enabled and mocked service calls passed heart rollback and retry, unlike, draft retention after failure, posting, Back and feed counts, confirmed deletion, private-character lockout and dispatch withdrawal. |
| Live mobile service | Read-only checks matched four migration versions, disabled signup and one pending dry-run file. No deployment, hosted test writes, new accounts or live interaction acceptance yet. |
| Android bundles | Single-worker production Hermes exports passed for the gated checkout and a separate enabled test copy with synthetic configuration. Checked the mobile origin, expected publishable value, controls and absence of the former project reference and secret keys. No signed APK or AAB. |
| Physical Samsung | **Portrait upload only** confirmed by the owner. Likes, replies, restart, other portrait actions and second-device behavior remain unverified. No new iOS result. |

### Portraits

- Saved characters have a separate photo flow. Pick a gallery image, preview it, check who can see it, then tap **Upload this photo**. Replace and remove have explicit actions. The existing 1024-pixel JPEG compression stays in place. Guest and historical files are untouched. No local import.
- The [portrait rollout](supabase/PREFLIGHT.md#portrait-rollout--25-december-2026) uses one private bucket and a verified server function. Profiles and feed authors use the current photo. A stale device cannot share a newly changed photo through the updated app. The server checks audience and the prior photo on replacement. Visibility changes take effect on new reads. Already displayed material may remain on screen until refresh.
- Improved connection and retry guidance. Applied the five SDK 58 patch updates recommended by Expo Doctor with `npx expo install --fix`. Expo is now 58.1.5. No new mobile library.

### Evidence from 25 December

| Check | Result |
| --- | --- |
| Local app | Node 24.14.0 passed 41 tests. Expo lint, TypeScript and Expo Doctor 20/20 passed after the patches. |
| Local database | Disposable PostgreSQL 17.12 and PostgREST 16.8 passed. A fresh client recovered its own private and shared characters while excluding another member's shared character. SQL tested restrictive access even with a permissive fixture policy, bad MIME and size, expired reservations, replacement, stale writes, withdrawal, removal, cascade and restoring a portrait reference. Storage metadata was synthetic. |
| Function | Deno lint, type checking and the two-member simulated test passed. The test used the real JPEG codec, intercepted SDK requests, checked metadata stripping and rejected invalid files and unauthorized access. It exercised an uncertain commit response. |
| Browser simulation | A temporary isolated web build enabled photo controls with mocked Auth, database and photo requests. Login, preview cancellation, upload, profile and feed images, a fresh browser context with empty preferences, refresh failure and retry, replacement, reload, removal and logout passed. |
| Live mobile service | Four migrations matched. The private JPEG bucket and JWT-verified function are live. Two confirmed disposable members passed the social and portrait suites in both directions. Fresh sign-ins restored the current photo. Private and anonymous reads, direct Storage access, cross-account edits and stale writes were denied. Replacement removed the old object and removal cleared both reference and file. Public signup stayed disabled. |
| Live web app | The exported app used two browser sessions against the mobile service. Cancel sent no upload. A synthetic gallery image was compressed to a 1024-pixel JPEG and restored on reload. B could see A's shared dispatch and portrait but could not select A's character. Refresh showed the replacement and then hid the withdrawn post. Removal persisted on reload. Both accounts logged out. The feed query was restricted to the test author. |
| Cleanup | Only the two temporary accounts and their test records were removed. The original account, session, character and dispatch counts matched preflight. Zero portrait files, references or cleanup entries remained. No personal files were used. |
| Android | Single-worker production Hermes export passed. Bundle checks found the explicit upload action, independent mobile URL and publishable value and excluded the prior backend reference and server code. Local Expo Go Android manifest returned 200 for SDK 58. No signed APK or AAB was built. |
| Physical devices | **Owner confirmed Samsung portrait upload.** Other device checks remain open, including physical cross-device recovery. |

### Samsung acceptance

On trusted Wi-Fi, start `npx expo start --go --clear --max-workers 1` from the mobile checkout. Open the QR code in Expo Go for SDK 58. Keep app storage intact. Use approved test identities and harmless sample content. Only report Android and Expo Go versions, pass or fail, and redacted symptoms.

- [ ] Use confirmed mobile account A. Check the existing collection. Create two private characters, edit one and switch in Characters and Create. Save a private dispatch.
- [ ] Share one character, publish a different dispatch and refresh Feed. Fully close Expo Go, reopen this same project online, and check session, selection, edits and posts.
- [ ] Sign into A on a second installation with no saved preferences. Confirm both private and shared characters are editable. Device selections and themes can differ.
- [ ] With the app loaded, disable Wi-Fi and mobile data, refresh Feed and verify the connection message. Reconnect and retry. Log out and try Back. Check guest records are unchanged.
- [ ] Use approved account B to confirm that A's characters cannot be selected, only the published pair appears in Feed, and hiding A's character removes the post on refresh. Publish from B and check newest-first order from A.
- [x] Upload a portrait on a physical Samsung. Owner confirmed on 25 December 2026.
- [ ] With the updated bundle, test preview and cancel, orientation, replacement, removal, private visibility, community feed visibility, withdrawal and second-device recovery. Verify denial of gallery access leaves the old portrait intact.

#### After hosted approval and an enabled build

Use two approved members A and B. Use only disposable test content. Keep passwords, tokens, links, screenshots with identifying content and email addresses out of reports.

- [ ] B publishes a dispatch. On Samsung, select A’s private character. Refresh Feed and open the reply count. Check that the heart is disabled, there is no composer and nothing was published.
- [ ] Switch to a shared A character in Characters. Check its name in Feed. Tap the heart rapidly and verify one saved like after refresh and restart. Refresh B’s installation. Both should show the same count. Switch to a second shared A character and verify a separate heart. Unlike and compare counts.
- [ ] Open the conversation from Feed. Confirm the original is above the replies. Send replies as A and B. Check the names, portraits, times and oldest-first order. Use **Load more replies** on a longer thread. Delete only your own reply and verify both feed counts after refresh.
- [ ] Disable both mobile data and Wi-Fi with Feed open. Tap a heart and wait for rollback. Try posting a reply in an already open conversation. Check that the draft survives failure. Reconnect and refresh before retrying.
- [ ] Hide A’s participating character and refresh B. Its reply and like should disappear. Restore sharing deliberately and compare counts. Hide B’s post, then its author separately. Check that the thread and counts disappear on refresh. Log out and try Back.

### Recommended next phase · Android release acceptance

1. **26 December** — Review the one pending migration, complete authorized mobile deployment, run the disposable two-member suite, verify cleanup and only then enable controls. Keep the existing app available if the gate stays closed.
2. **27–28 December** — Finish Samsung and independent installation checks. Prioritize session loss, wrong-account access, hidden content, duplicate writes and photo recovery. Confirm a free distribution route, build identity and approved tester list.
3. **29–30 December** — Prepare a signed internal Android candidate if authorized and available within the free quota. Check installation, upgrade with existing guest data, restart, logout and the installed mobile callback scheme. Resolve blockers before inviting the closed group. Keep registration disabled and defer larger social features.

## Phase 3B.7 and Phase 4

### Closed beta · 23 December 2026

**Phase 3B.7 deployed.** On `oqmigiosrpxesyonafgv`, public registration is disabled. Email login remains enabled and email confirmation remains required. The CLI applied `20261217002320_characters.sql` and `20261217002321_dispatches.sql`. The final history matched and the dry run listed no pending migrations. Only `asl_social` was added to the exposed schemas. Neither the private schema nor author account IDs or credentials are exposed through social reads. [Deployment record](supabase/PREFLIGHT.md#applied-state).

**Phase 4A.** Log in with a confirmed mobile account supplied by the beta administrator. Open Characters to create a private character with a name and optional text. Edit it or add and switch characters. Choose **Share character with community** to share a profile. Making a character private hides its published dispatches from others. Sharing it again reveals those previously published dispatches. Cloud profiles use initials. Guest portraits and all existing local collections stay on the device.

**Phase 4B.** In Create, select an author and save a private dispatch or publish from a shared character. Publication creates a private row first. If the visibility update fails, check Characters and publish the existing draft to avoid duplicates. Change a dispatch’s visibility on its profile. Feed includes only community dispatches by community authors, newest creation time first, with UUIDs breaking ties. Refresh or reopen Feed for changes. Both Feed and Characters support loading older posts.

| Verification | Result |
| --- | --- |
| Local and simulated | Node 24.14.0 passed 34 tests. Coverage includes account-bound tokens, isolated device preferences and restoration, allowed text fields, privacy, pagination and uncertain publication. Expo lint and TypeScript passed. The PostgreSQL 17.12 and PostgREST 16.8 rehearsal passed with mutual feed reads, private profile checks, reversal, restore and synthetic Auth. |
| Live service | Two confirmed temporary members used ordinary password sessions through the Data API. Each read the other's published post and author. Both were denied private reads and edits. Protected column reads, guest access, cross-account changes and deletes, author reassignment and foreign posting were denied. Hiding an author withdrew the post. |
| Live browser | A temporary headless browser exercised the exported app against the independent hosted service. Guest creation, login, private creation, name and introduction edits, switching authors, private save, publishing, making a dispatch private and republishing, mutual visibility, newest-first order, logout, restoration, hiding an author and unchanged guest bytes passed. |
| Cleanup | Only disposable accounts created for these checks and their own data were removed. Read-only counts confirmed zero users, identities, sessions, characters and dispatches. An administrator must provision approved testers before anyone can sign in. No email was sent. |
| Bundles | Sequential single-worker production exports for Android, iOS and web passed. The mobile URL and publishable value were present and the prior project reference was absent. |
| Devices | No new Android or iOS device test. The earlier Samsung result used the previous backend. Verify native storage, refresh, navigation and both-account behavior on real devices. |

**Owner recovery.** The separately approved third migration deployed the no-argument `asl_social.my_character_ids()` lookup. The server supplies only the caller's IDs, including shared characters. A fresh installation fetches those profiles under RLS. Only theme and selection are device preferences. See [the hosted checks](supabase/PREFLIGHT.md#applied-state).

**25 December pre-deployment review.** All three original migration hashes and remote versions matched. Public signup was still disabled. The disposable PostgreSQL 17 and PostgREST two-member test restored private and shared characters on a fresh client and excluded the second member's shared character. Node 24 passed 36 tests, lint and TypeScript passed and Expo Doctor flagged the same five patch updates. Physical cross-device recovery remains open.

**Limits on 23 December.** No media uploads, automatic imports, offline cloud queue, realtime subscription or public enrollment. Feed changes appear on refresh. Existing guest and account snapshots are untouched. Expo Doctor flagged five SDK 58 patch updates. The app code requires a new bundle on each test device.

## Phase 3A · Accounts and authentication

The mobile client implements email registration, password login, device logout, session restoration and refresh, private account settings, protected routes and PKCE confirmation. The owner verified login on a physical Samsung Android device against the prior backend. That version made no social database or cloud storage calls.

Phase 2 remains available in guest mode. It includes multiple characters, switching in the profile and composer, editable introductions and attributes, portraits, chronological text dispatches with moods, and Sunflower Yellow, Black and White and Jungle Green themes. The feed resolves each author's current name and photo by character ID.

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
- Signed-out users can log in or explicitly continue as guests. The sign-up route is disabled. When configuration is absent, the app opens in guest mode with a setup notice. Anyone with device access can open the shared guest collection.
- Each verified mobile account has separate device preferences and a cloud character list. Prior account snapshots and portraits remain in their original scopes. On an identity change the app unmounts the previous screens and drafts before loading another collection. Signing in never assigns or uploads guest data. Logging out retains the account’s device preferences for its next login.
- `src/auth` owns the Supabase client, session verification, encrypted native adapter, access rules and PKCE support. Expo Router guards the lab, authentication screens and account route in `src/app/_layout.tsx`. Login and confirmation events lead to the home screen after verification. The lab provider handles character data only. See [storage notes](src/services/README.md).
- On startup the client restores the session, checks expiry and validates the user with Supabase before opening cloud account data. A failed verification blocks access with retry and logout options. Automatic refresh follows native foreground state. An expired session must refresh or be verified again. Late responses from a previous identity are ignored.

### Configure the mobile project

1. In the [mobile dashboard](https://supabase.com/dashboard/project/oqmigiosrpxesyonafgv), confirm the reference and name above. Use **Connect** for the project URL and **Settings → API Keys** for its [publishable key](https://supabase.com/docs/guides/getting-started/api-keys). Do not use any secret or legacy service key. Stay on Free.
2. On a new checkout run `cp -n .env.example .env.local` in the mobile root. Set `EXPO_PUBLIC_SUPABASE_URL=https://oqmigiosrpxesyonafgv.supabase.co` and set `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` to that project's `sb_publishable_` value in the ignored file. Leave the tracked template blank. [Expo bundles public variables](https://docs.expo.dev/guides/environment-variables/). Keep credentials out of these files and chat.
3. With Node 24, run `npm ci` only on a fresh checkout. Restart using `npx expo start --clear --max-workers 1` and fully reload. An unrecognized project or missing configuration leaves guest mode available. Never start an old build for this test.
4. Have the authorized administrator provision confirmed mobile members privately in Authentication → Users. Keep public registration disabled and email confirmation on. Do not enable anonymous sign-in. Password login needs no callback.
5. Before any later registration exercise, verify the mobile project's exact redirect `absurdsociallabmobile://auth/confirm` and the generated `{{ .ConfirmationURL }}` email link. Add redirects only with approval. Expo Go cannot register the mobile scheme. Test the installed build first. Use a separate exact Expo web callback only if required. Leave website settings alone.

### Email confirmation behavior · deferred during the beta

Registration with a returned session triggers verification. Registration without a session displays a pending message unless the server explicitly reports a confirmed email. An existing address can produce a deliberately ambiguous response. A pending message cannot guarantee delivery or a new account. Confirmed email and active login are separate states.

Open the latest email on the installation that initiated signup. Supabase verifies the email and redirects with a short-lived, single-use authorization code. The app exchanges it using the locally stored PKCE verifier. It never trusts a user ID, token or return destination from a link. If the link opened elsewhere or the code expired, try password login after confirmation. A link alone never unlocks the collection.

### Security and limitations

Native auth records, including PKCE state, use Expo Crypto AES-256-GCM. SecureStore holds a device-bound key and AsyncStorage holds authenticated ciphertext so large tokens need no plaintext fallback. The web client uses Supabase's browser storage and relies on a trusted web origin. Protect it from injected scripts. Passwords are transient form inputs only. Device logout uses local scope and requests revocation of this session. Server revocation can fail offline. Other devices remain signed in.

Guest records, character snapshots and local images are unencrypted. Per-account paths and route guards provide separation inside the app. They cannot protect data from someone with direct filesystem, browser storage or debugger access. Storage eviction, device reset or uninstall can lose local data. Web tabs can overwrite concurrent edits to the same collection. Authenticated startup requires network verification. Custom schemes can be claimed by other apps. Evaluate verified universal links and Android App Links before production.

## Manual verification

Run `npm test`, `npx expo lint`, `npx tsc --noEmit` and `npx expo-doctor`. Use a consistent installation or browser origin. Never clear storage, share credentials or forward confirmation links. Record only OS, client, build and redacted results. Use approved mobile accounts and test data only.

1. **Login and restore.** Start in guest mode, record a guest marker, then exit guest mode. Log in as A. Privately verify Account settings. Create two characters and edit one. Switch author and theme, relaunch online and verify both characters and the selection.
2. **Visibility.** Save a private dispatch. Share one author and publish a different dispatch. Log out and try Back and protected routes. Confirm the login screen has no registration option.
3. **Account separation.** Log in as B. Check Feed for only the published pair. Neither A character should be selectable. Publish a B dispatch and verify it appears first for both members after refreshing. Hide A's author and verify B no longer sees the A dispatch after refresh.
4. **Guest isolation.** Reopen guest mode. Verify the original guest marker and no account data. Check that the guest marker never entered the community.
5. **Registration.** Confirm public signup remains disabled. Do not send signup email during the closed beta.
6. **Errors.** Check malformed email, one incorrect password attempt and an offline login. Background across expiry, resume online and verify refresh. Repeat offline and check that expired data is blocked. Restore connectivity and retry. For a missing-settings test use a separate launch with both public variables unset and `EXPO_NO_DOTENV=1 npx expo start --clear`. Expect guest access, setup notices and no account access. Keep the existing environment file intact.

### Phase 2 regression checklist in guest mode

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

The [database and migration proposal](PHASE_3B.md) covers private Auth identity, multiple characters, public visibility, chronological dispatches, observations, replies, blocking, reporting, Storage and database-enforced ownership. The proposed initial audience is signed-in members. Current local IDs include slugs and numeric strings. Use private, retry-safe mappings and explicit consent for selected authenticated records. Never upload guest data automatically. The new project has a separate migration history.

Phase 3B.1 (`beceb0a`) covers local SQL and authorization tests for characters and dispatches. Community visibility is limited to authenticated members. Phase 3B.2 (`af18847`) added the [deployment preflight](supabase/PREFLIGHT.md), catalog query, ignore rules and two-account acceptance script. The earlier PostgreSQL 16.16 and PostgREST 16.8 results used disposable data.

### Phase 3B.3 · Hosted inspection · 18 December 2026

**Historical website inspection, superseded.** Supabase CLI 3.6.0 verified management access to `dqqrpojcdogfrxcygier` with the local credential store available. This resolves the earlier authentication blocker. The CLI identified the shared target as production. No recoverable backup was verified.

| Read-only check | Result |
| --- | --- |
| Catalog | PostgreSQL 17.6 reported a read-only transaction. Across nine non-system schemas, `auth` had 27 tables, `storage` 10, `realtime` 3, `vault` one table and one view, and `extensions` two views. `graphql`, `graphql_public`, `pgbouncer` and `public` had no tables or views. Neither `asl_social` nor `asl_private` existed. |
| Permissions | `postgres` can create schemas and reference the UUID primary key `auth.users(id)`. UUID generation, `auth.uid()` and `auth.jwt()` are available. Neither `anon` nor `authenticated` has role memberships, superuser status, RLS bypass, schema creation or SELECT on any `auth.users` column. Both receive broad default grants in `public`. Keep the dedicated schemas and explicit grants. Six enabled DDL event triggers were present. The sole publication, `supabase_realtime`, does not publish all tables. |
| Data API | A configuration preview confirmed the API is enabled. Exposed schemas in order are `public`, `graphql_public`. The extra search path is `public`, `extensions`. Neither proposed schema appears in either list. |
| History and preview | `supabase_migrations.schema_migrations` was absent and the CLI listed no remote versions. This cannot rule out manual changes. Both local SHA-256 hashes matched the preflight. The hosted dry run listed only `20261217002320_characters.sql` followed by `20261217002321_dispatches.sql`, with no roles or seeds and Vault skipped. |
| Recovery | `backups list` returned an empty list and no physical recovery window. WAL-G was enabled and point-in-time recovery was disabled. No successful backup timestamp, retention period or tested restore was established. |

This historical preview is retired. Never repeat it against the website. No migration, remote setting change, user data upload or hosted acceptance write occurred.

Node 24 passed all 22 tests. Expo lint, TypeScript and Expo Doctor (20/20) passed. The hosted acceptance script was syntax-checked only. No new bundle, browser or physical device checks were run.

### Phase 3B.4 · Recovery review · 20 December 2026

**Historical website recovery review, superseded.** Started at clean `33e5f99`, which already recorded Phase 3B.3. CLI 3.6.0 still had management access. The shared project is on Free. The backup listing returned no entries or physical recovery window. PITR was off. No usable recovery point or retention period is established.

Read-only presence checks confirmed Auth users and identities. The old mobile build used website Auth. Storage buckets, objects, Vault entries and MFA factors returned no rows in those checks. Both migration hashes still match the [preflight](supabase/PREFLIGHT.md). The earlier PostgreSQL 16 synthetic restore does not establish recovery of hosted PostgreSQL 17.6 or Auth.

Expo lint and TypeScript passed. This documentation-only review reused the previous 22/22 application tests and 20/20 Doctor results. No new mock, browser, bundle, live sign-in or physical device tests were run.

### Phase 3B.5 · Local recovery rehearsal and repository · 23 December 2026

**Historical rehearsal.** Started at clean `4188ceb`, one commit ahead of the local tracking ref. Both migration hashes still match the [preflight](supabase/PREFLIGHT.md). That rehearsal used no production connection, export, deployment, API change or hosted acceptance test. The website and existing collections are unchanged.

- **Host.** About 713 GiB free under home and 45 GiB in temporary storage. The 7.5 GiB machine reached full swap. No GnuPG recipient was available. Encrypted scratch space, protected swap, network isolation and a matching managed restore environment remain unverified. Temporary tools allowed small sequential tests.
- **Local services.** [Synthetic rehearsal](supabase/README.md#reproduce-the-local-checks) passed on PostgreSQL 17.12 with GnuPG 2.4.4. Restored a populated social archive and checked author links and privacy. Separately restored encrypted Auth data on Supabase Auth 2.200.0 with a fresh signing key. User and identity links, confirmation, password hash and session and refresh-token counts matched. Both migrations applied against restored Auth. Original synthetic password login and user verification passed. Transactional reversal checks covered the first migration alone and both together, rejecting populated tables and unexpected dependencies. Hosted versions, project settings, migration history and website sessions remain untested.
- **Repository.** [Character and dispatch operations](src/services/social.ts) passed through PostgREST 16.8 with two synthetic members. Private creation, separate publication, denied cross-account changes, current authors, chronological paging and hiding published posts with their author passed. No app wiring, uploads, imports or owner lookup. Before integration, provide a verified account-bound client and abort on scope changes. Listing all owned characters still needs a reviewed database operation.
- **Automated and mock checks.** Node 24.14.0 passed 28 tests including six new repository tests. Expo lint and TypeScript passed. Expo Doctor passed 19/20 and requested SDK 58 patches for Expo, @expo/ui, expo-linking, expo-router and expo-splash-screen. Dependencies unchanged. No new browser, bundle, live service or physical device checks.

### Phase 3B.6 · Independent mobile beta · 23 December 2026

The shared-project recovery and deployment proposals are retired. The new mobile project had no existing application relations, users, identities or Storage data during the read-only inspection. The ignored environment was switched to its verified public configuration. The dry run listed exactly the two reviewed migrations. No hosted changes were made by the preflight.

| Current evidence | Outcome |
| --- | --- |
| Local and simulated | Node 24 passed all 28 tests including rejecting the previous project. Expo lint and TypeScript passed. Doctor passed 19/20 with the same five patch recommendations. A temporary local PostgREST harness exercised the updated hosted suite’s authorization and cleanup checks using two synthetic identities. |
| Live mobile service | Verified the public Auth endpoint, management identity, empty database counts, history and API settings. No live login or hosted RLS writes. The configuration preview changed only the proposed exposed schema list. |
| Bundles | Sequential single-worker Android and iOS Hermes exports and web export passed. All contained the expected mobile URL and publishable value and omitted the previous project reference. |
| Browser and devices | No new interactive browser check or physical Android or iOS test. The prior Samsung result applies only to the historical configuration. |

The approved rollout and verification are recorded in [Phase 3B.7 and Phase 4](#phase-3b7-and-phase-4).

### Later work

After release acceptance, prioritize blocking and reporting before wider participation. Later explore image dispatches, Observe relationships and discovery without popularity ranking.
