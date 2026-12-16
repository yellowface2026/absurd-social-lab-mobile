# Local data and restoration

Each installation has the original shared guest collection and separate local collections for authenticated users. Login fields never enter the lab state. Treat the character snapshots and photos as unencrypted.

## Account isolation

The auth provider in src/auth validates restored identities through Supabase Auth. The root layout gates navigation and remounts the collection by scope, discarding the previous UI state. Each repository closes over its own storage key and portrait cleanup function. A pending save cannot target a newly selected account.

The guest collection keeps the Phase 2 key and character-portraits directory. Account keys use absurd-social-lab/accounts/ followed by the project hostname and verified user UUID. Portrait paths use a separate directory or web cache path for that scope. Recovery backups are prefixed with the collection key. Local logout keeps the account files on the device. Guests have no claim on account data and signing in never imports guest records.

The Supabase session lives outside the lab repository. See [the authentication setup and security notes](../../ROADMAP.md) for native encryption, browser storage and server verification.

## Boundaries

- The root layout waits for useRestoreLab. LabProvider receives restored state and exposes actions to screens through useLab. It skips saving the initial render.
- LabRepository supplies load and save. createLocalStore adapts an AsyncStorage-compatible key/value store, validates persisted input and provides explicit recovery. A backend adapter can sit behind the provider later.
- The guest key `absurd-social-lab/local` and each account key hold a version 2 JSON object with personas, statuses and preferences (activeId and themeId). One snapshot keeps dispatch author IDs, character data and preferences consistent for this small local prototype.
- Each character has a stable local ID, name and creation timestamp. Existing description and tags hold the short introduction and personality traits. Other optional details include species, occupation, ability, weakness, alignment, mission, backstory and photo. Legacy currentForm, currentState, coreMood and catchphrase survive edits.
- A dispatch references personaId. The feed resolves the current name and photo on render. No account data is required.

## Failure behavior

1. A missing key starts an empty lab. No default snapshot is written at startup. Restore ignores repeated record IDs, falls back to the first character and default theme for stale preferences, and normalizes optional profile fields.
2. Version 1 upgrades only after validation. For missing creation dates, use the earliest known dispatch or import time and mark the date as estimated. Sessions from the original in-memory prototype cannot be recovered after they ended.
3. An unreadable key or unknown version blocks editing and offers retry. Malformed JSON, missing required data and orphan dispatches also allow explicit recovery. Recovery copies the original bytes to `<collection-key>/damaged-<timestamp>` before starting fresh. Backup failure leaves the original intact. There is no automatic backup merge or restore UI.
4. Save operations run in order. If a write fails, the user can retry the latest in-memory state. Closing the app with an outstanding write may lose unsaved changes.
5. The image picker grants access to the selected image. The editor previews a compressed JPEG with a 1024-pixel maximum edge. Saving moves the processed image into the native documents directory under `character-portraits`. Web uses the origin's Cache Storage in a secure context. Only managed filenames are restored. Initials cover missing images. Unreferenced previous portraits are removed after the snapshot succeeds. Interrupted saves or cleanup failures can leave unused files.

## Future backend

Keep private account and session storage separate. Introduce account-scoped backend repositories, permanent server IDs and an explicit local-to-server ID map. Import local characters and dispatches only after an ownership decision. Preserve author links and let users choose which content to publish. Keep Observe relationships and media access policies separate from profile fields. Never upload the entire local snapshot as a public profile.
