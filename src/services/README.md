# Local data and restoration

Each installation retains the original shared guest collection and any historical local account collections. Signed-in mobile users now open cloud data. Login fields never enter the lab state. Treat the character snapshots and photos as unencrypted.

## Account isolation

Only the independent mobile Supabase project (`oqmigiosrpxesyonafgv`) is accepted. Its project hostname selects a distinct session key before Auth restoration. Older account collections, portraits and sessions remain in their original scopes. An email match grants no access. There is no migration from the website or from guest mode.

The auth provider in src/auth validates restored identities through Supabase Auth. The root layout gates navigation and remounts the collection by scope, discarding the previous UI state. Each repository closes over its own storage key and portrait cleanup function. A pending save cannot target a newly selected account.

The guest collection keeps the Phase 2 key and character-portraits directory. Historical account keys use absurd-social-lab/accounts/ followed by the project hostname and verified user UUID. Portrait paths use a separate directory or web cache path for that scope. Recovery backups are prefixed with the collection key. Local logout keeps the account files on the device. Guests have no claim on account data and signing in never imports guest records.

The Supabase session lives outside the lab repository. See [the authentication setup and security notes](../../ROADMAP.md) for native encryption, browser storage and server verification.

## Signed-in cloud data

`MemberLab` opens only after Auth verification. `watchSession` supplies the last server-verified token for exactly one user. Refresh replaces the token after verification. Expiry, logout and switching identity invalidate access. Unmounting cancels outstanding requests.

`myCharacters()` calls the [owner-only function](../../supabase/migrations/20261223222000_my_character_ids.sql) without arguments. The server derives ownership from the verified caller and returns only their character UUIDs. The repository requests safe profile columns in batches of 50 under RLS. It refuses unexpected rows and ignores results after an account switch. Community feed authors never supply the character picker.

`cloudPreferences` stores only the active character ID and theme in version 2 at `absurd-social-lab/cloud/<project-host>-<verified-user-uuid>`. Restore accepts version 1 preferences but ignores the old ID list. The next preference change writes version 2. A stale selection falls back to the first returned character. A fresh device can recover private and community characters without any saved preferences. Reads precede ordered saves. Failed or unsupported reads block opening and leave the bytes untouched. There is no local copy of cloud dispatches or profiles. The guest store and older account snapshots are never opened by the cloud provider.

## Guest and historical local snapshots

- The root layout waits for useRestoreLab. LabProvider receives restored state and exposes actions to screens through useLab. It skips saving the initial render.
- LabRepository supplies load and save. createLocalStore adapts an AsyncStorage-compatible key/value store, validates persisted input and provides explicit recovery. Guest mode has no cloud repository.
- The guest key `absurd-social-lab/local` and each account key hold a version 2 JSON object with personas, statuses and preferences (activeId and themeId). One snapshot keeps dispatch author IDs, character data and preferences consistent for this small local prototype.
- Each character has a stable local ID, name and creation timestamp. Existing description and tags hold the short introduction and personality traits. Other optional details include species, occupation, ability, weakness, alignment, mission, backstory and photo. Legacy currentForm, currentState, coreMood and catchphrase survive edits.
- A dispatch references personaId. The feed resolves the current name and photo on render. No account data is required.

## Failure behavior

1. A missing key starts an empty lab. No default snapshot is written at startup. Restore ignores repeated record IDs, falls back to the first character and default theme for stale preferences, and normalizes optional profile fields.
2. Version 1 upgrades only after validation. For missing creation dates, use the earliest known dispatch or import time and mark the date as estimated. Sessions from the original in-memory prototype cannot be recovered after they ended.
3. An unreadable key or unknown version blocks editing and offers retry. Malformed JSON, missing required data and orphan dispatches also allow explicit recovery. Recovery copies the original bytes to `<collection-key>/damaged-<timestamp>` before starting fresh. Backup failure leaves the original intact. There is no automatic backup merge or restore UI.
4. Save operations run in order. If a write fails, the user can retry the latest in-memory state. Closing the app with an outstanding write may lose unsaved changes.
5. The image picker grants access to the selected image. The editor previews a compressed JPEG with a 1024-pixel maximum edge. Saving moves the processed image into the native documents directory under `character-portraits`. Web uses the origin's Cache Storage in a secure context. Only managed filenames are restored. Initials cover missing images. Unreferenced previous portraits are removed after the snapshot succeeds. Interrupted saves or cleanup failures can leave unused files.

## Future imports

Keep private account and session storage separate. Require explicit consent and a permanent local-to-server ID map before enabling any imports. Import local characters and dispatches only after an ownership decision. Preserve author links and let users choose which content to publish. Keep Observe relationships and media access policies separate from profile fields. Never upload the entire local snapshot as a public profile.

## Mobile cloud portraits · deployed 25 December 2026

The fourth migration enables validated attachments in nullable `portrait_path`. Profile reads now accept only a character-bound UUID pair ending in `.jpg`. `cloudPortrait` is separate from local `photo`. Only the signed-in lab can resolve cloud references using the verified member client. Concurrent reads share an in-flight request. Image bytes stay out of JSON, preferences and Expo Image's disk cache. Feed refresh re-reads current references. A fresh login restores portraits with the owner list. Already displayed images cannot be recalled remotely.

The [hosted portrait checks](../../supabase/PREFLIGHT.md#portrait-rollout--25-december-2026) passed for both accounts. Save a character first. Choose a gallery image on its profile, review the audience and explicitly tap **Upload this photo**. The app preserves the 1024-pixel, 0.82 JPEG compression. Cancel and text edits send no photo. Removal has separate confirmation. A changed portrait or audience on another device blocks a stale replacement. Reload after an uncertain save. No local schema change, migration, import, guest upload or deletion of local portraits.

## Community interactions · staged

The [rollout](../../supabase/PREFLIGHT.md#interaction-rollout--25-december-2026--pending-approval) gates member controls and the conversation route. Guests keep local dispatches unchanged. No preference, snapshot or portrait format changes. Counts, pending likes and reply drafts live only in the verified session's mounted screens. A private selection sends no character ID to the counts function. The server independently checks visibility and ownership for every mutation.

Load one summary batch per feed page. Each heart belongs to a single selection and loaded page. It survives list cell recycling and rolls back on failure. Refresh waits for pending interaction writes on the requested posts. Replies page forward by original creation timestamp and UUID. Use the existing portrait reader for current community authors. After a lost write response, refresh before retrying. No background replay of uncertain replies.
