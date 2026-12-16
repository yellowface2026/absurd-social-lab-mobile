# Absurd Social Lab mobile roadmap

## Normal is optional.

This is a low-pressure, conversation-first social app. People can introduce themselves through photos, memes, illustrations, fictional characters, abstract images or their everyday selves. Animal images are one possibility. Humor and fiction are optional. A character needs only a name. The profile draws on game introductions without points, combat, ranks or compulsory attributes.

Absurd Social Lab is the internal project name. The provisional display name lives in `app.json` under `expo.name`. The app reads it through `src/constants/brand.ts`. Preserve the project slug, stable URL scheme, storage namespaces and application IDs when changing the display name.

## Phase 3A · Accounts and authentication

The mobile client implements email registration, password login, device logout, session restoration and refresh, private account settings, protected routes and PKCE confirmation. Live Supabase credentials, email delivery, native secure storage and device testing remain operator checks. The mobile app makes no social database or cloud storage calls.

Phase 2 remains available within each collection. It includes multiple characters, switching in the profile and composer, editable introductions and attributes, portraits, chronological text dispatches with moods, and Sunflower Yellow, Black and White and Jungle Green themes. The feed resolves each author's current name and photo by character ID.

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
4. In Authentication → URL Configuration → Redirect URLs, add the exact mobile redirect `absurdsociallabmobile://auth/confirm` and save. Preserve existing website entries and the Site URL. For a separate web build, allow its own exact origin plus `/auth/confirm`. Mobile always uses the app scheme. An unlisted redirect may fall back to the project's Site URL.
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

Run `npm test`, `npx expo lint`, `npx tsc --noEmit` and `npx expo-doctor`. Unit tests use synthetic sessions. Run these checks separately on iOS and Android and record the build, OS and outcome.

- [ ] Start without Supabase variables. Verify guest data still opens, login and signup show setup guidance, and the account route is inaccessible.
- [ ] Create a guest character and portrait, post a dispatch with a mood, switch the theme and close the app. Restore configuration and restart. Choose Continue as guest and confirm everything remains.
- [ ] Exit guest mode. Try direct navigation to Account, Feed and Create while signed out. Confirm no private data appears. Try an invalid password, then log in with confirmed test account A.
- [ ] Verify a new account starts empty. Create characters, switch authors, choose photos, post dispatches and change theme. Confirm email appears only in Settings → Account settings.
- [ ] Force-close and reopen. Check session, active character, portraits, dispatches and theme. Background beyond token expiry and resume online. Check refresh. Repeat offline and confirm expired access is blocked.
- [ ] Log out. Try Back and a direct account link. Sign in as B and verify A's saved data and drafts are absent. Create a similarly named character and a different portrait. Return to A and then guest mode and verify each collection is unchanged.
- [ ] Register an approved test address. With confirmation required verify pending state, then open the email on the same device with the app closed. Repeat with a fresh registration while the app is open. Verify the exchange or password login after confirmation. Check an expired or reused link while signed out.
- [ ] Verify email delivery restrictions and missing, unavailable or invalid configuration produce usable errors. Avoid including secrets or complete confirmation links in logs or screenshots.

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

Design account ownership, private preferences and public character records with separate access controls. Use the verified account ID for ownership, a distinct server ID for each character and stable author references for dispatches. Plan row-level security tests with two accounts before enabling database access. Design an explicit, opt-in import with ID mapping, duplicate prevention, rollback and conflict handling. Plan protected portrait storage separately. No automatic guest migration.

Later explore replies, conversations, image dispatches, Observe relationships and discovery without popularity ranking.
