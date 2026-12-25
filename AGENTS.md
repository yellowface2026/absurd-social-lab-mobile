This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint and typecheck before declaring any task done.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Absurd Social Lab

Read [ROADMAP.md](ROADMAP.md) and [the storage notes](src/services/README.md) before changing the product or its data. This repository owns the mobile app. Leave the sibling Next.js website and its production Supabase project completely untouched. Never target them for queries, exports, configuration, migration, testing or recovery.

### Independent mobile backend · 23 December 2026

- Only use `absurd-social-lab-mobile` (`oqmigiosrpxesyonafgv`, eu-west-1). Pin the HTTPS origin in `src/auth/policy.ts` and the target in `supabase/tests/hosted.py`. Use explicit CLI targets. Do not rely on a cached link. No paid services or additional projects.
- Start with fresh mobile accounts. Never copy, merge or reassign website accounts, sessions, guest data, previous collections or portraits. Keep prior local scopes intact. No production exports.
- Follow the [mobile preflight](supabase/PREFLIGHT.md). Obtain explicit approval before remote database, API or Auth changes and test writes. Verify RLS with two real mobile test accounts before wiring the repository into the app. Never expose `asl_private` or owner IDs. Use only a publishable key and the verified member session in the app.
- Keep the beta small. Preserve existing screens and guest functionality, private creation, explicit publication and the chronological feed for members. Run resource-heavy checks sequentially on the 8 GB laptop. Use the small disposable SQL runner instead of a full local stack.

### Product and implementation

- “Normal is optional.” Real photos, animal images, memes, illustrations, fictional characters and abstract images all belong. Users have no obligation to be funny or unconventional. Keep the public name provisional in app.json (expo.name), accessed through src/constants/brand.ts. Preserve the internal project name and identifiers.
- Build a conversation-first social network where people introduce themselves as characters. Humor, fictional details, real photos and serious self-expression are equally welcome. Keep everything beyond a name optional and free-form.
- Use character introductions with a prominent portrait, a readable short introduction, compact attributes and dispatches. Avoid personal-brand layouts, popularity metrics, ranking, combat, levels, points and mandatory gamification. Keep the existing visual direction until the owner chooses a new one.
- Use “character” in the UI. The internal Persona model represents a public character. Never surface account emails, credentials or private settings in profile data. Keep accounts, characters, dispatches, social relationships and preferences distinct. Preserve many characters per account and stable IDs across edits.
- Keep shared styles and theme definitions in src/theme. Sunflower Yellow is the default. Preserve Black and White and Jungle Green.
- Keep screens thin. Use useLab for state changes, src/logic for pure rules and src/services for storage and platform integrations. Preserve the startup read barrier, ordered writes, explicit schema migrations and author references. Add a restoration test for every schema change.
- Keep application snapshots non-sensitive. Only encrypted native auth records may use AsyncStorage in the separate session adapter. Persist managed relative portrait filenames. Keep binary images out of JSON. Preserve prior portraits until the replacement snapshot saves.
- Phase 3A introduced Supabase Auth. Keep the client and auth state in src/auth. Restore and verify before mounting a collection. Preserve Expo Router guards, logout, expiry handling and the distinction between pending confirmation and an authenticated session.
- Use only EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY in ignored local environment files. Keep .env.example blank. Never embed privileged keys, copy website auth or log credentials, sessions or confirmation URLs. Keep the native PKCE callback absurdsociallabmobile://auth/confirm separate from browser redirects.
- Keep the original guest key and portrait paths intact. Scope account storage, backups, portraits, active character and preferences by verified project and account. Remount the collection when identity changes. Never implicitly assign or upload guest data. Only explicitly confirmed gallery portraits for saved mobile characters use the [private portrait function](supabase/PREFLIGHT.md#portrait-rollout--25-december-2026). Direct client Storage writes and imports remain outside this beta.
- Read the setup and verification sections in ROADMAP.md. Report mock, live service, bundle and physical device checks separately.
- Run npm test with Node 24, npx expo lint, npx tsc --noEmit and npx expo-doctor after each stage. Distinguish web and bundle checks from real device tests.
- Keep environment files, credentials, generated builds and dependency directories out of Git. Obtain approval for a commit. Never push without authorization.

### Verification checkpoint · 25 December 2026

- Phase 3B.5 is checkpoint `b12f20e`. [Phase 3B.7 and Phase 4](ROADMAP.md#phase-3b7-and-phase-4) passed hosted authorization and live web tests. Keep public signup disabled. Four reviewed migrations are deployed. The two-member portrait checks passed on 25 December. Restore characters through the zero-argument `asl_social.my_character_ids()` and normal RLS reads. Never trust a device index or supply an account ID for ownership. See the [verification record](ROADMAP.md#verification-record) and [independent backend](ROADMAP.md#independent-mobile-backend). The Samsung login result applied to the previous backend only. Mobile-device acceptance remains open.
- Test an existing confirmed mobile account before sending any registration email. Keep passwords, tokens and links out of chat and logs. Verify the installed native client handles the mobile scheme independently. Never modify website callbacks.
- [Phase 3B](PHASE_3B.md) and [storage notes](src/services/README.md) define privacy, publication and restoration rules. Keep explicit consent and retry-safe mapping as prerequisites for any separately approved future local import.
