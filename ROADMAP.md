# Absurd Social Lab mobile roadmap

## Product direction

People introduce themselves as characters and talk through dispatches. A character can be a person, a joke, a fictional creature, or a mixture. Leave space for everyday conversation without popularity contests or compulsory play. Lead with the portrait, name and voice. Use optional details to give a character depth.

## Phase 2 · Local characters and persistence

Implemented locally. Physical iOS and Android verification is pending.

- Expo SDK 58, React Native, TypeScript and Expo Router. The home screen links to Feed, Characters, Create, Settings, Login and Sign up.
- Multiple characters with switching from the character screen and composer. Name is required. Introduction, species, occupation, ability, weakness, alignment, mission, backstory and comma-separated traits are editable free text.
- Photo selection, replacement, cancellation and removal. Character introductions show the portrait, creation date, optional attributes, backstory and authored dispatches.
- Newest-first text feed with optional moods. Renames and photo edits propagate to existing dispatches through stable character IDs.
- Sunflower Yellow, Black and White and Jungle Green themes. Local data, active character and theme restore at startup.
- Login and sign-up are placeholders. No remote writes, publishing, social graph or account separation.

## Architecture

Routes live in src/app. Components share styles from src/theme. Public Persona and Status types live in src/types. Pure character rules live in src/logic. The lab provider owns mutations. The local repository restores versioned snapshots and platform-specific services manage portraits. See [storage and migration details](src/services/README.md).

The device holds one collection. AsyncStorage is unencrypted, capacity is finite and each edit rewrites the snapshot. Device reset, app removal or browser storage eviction may remove data. Photos are static JPEGs. Server sync, account recovery and cross-device access are unavailable. Existing in-memory sessions did not write historical data.

## Next milestones

1. Complete the physical device checklist below. Confirm portrait persistence on cold launch, including large and rotated camera photos, on both platforms.
2. Plan Supabase authentication and private account preferences separately from public characters. Require at least one character during onboarding and allow more. Design ownership rules, row-level security, durable IDs and an opt-in import that preserves dispatch authors. Test isolation between two accounts before enabling sharing.
3. Add database-backed characters and dispatches and Supabase Storage for portraits with explicit access policies. Define offline behavior and conflict resolution before sync.
4. Explore conversations, replies, threads, image dispatches, Observe and Unobserve relationships and discovery of unfamiliar characters. Keep attention on conversation and avoid ranking by popularity.

## Verification

With Node 24 and dependencies installed, run the following in the mobile repository.

```sh
npm test
npx expo lint
npx tsc --noEmit
npx expo-doctor
```

The tests cover identity, legacy records, restoration, themes, corruption, write ordering and photo references. Use a compatible native client with the installed modules. Rebuild an older development client if its native modules or configuration are stale. Run `npx expo start` to connect.

### Manual device checklist

Run separately on iOS and Android. Record the OS, client and build, and any failures.

- [ ] Start the app. On a clean install confirm Sunflower Yellow and an empty feed.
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
