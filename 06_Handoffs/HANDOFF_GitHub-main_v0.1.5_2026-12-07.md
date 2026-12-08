# School Schedule Builder — GitHub main handoff v0.1.5 (2026-12-07)

**From:** Claude (Claude Code, desktop) · **Supersedes:** `HANDOFF_GitHub-main_v0.1.4_2026-12-07.md`
**Status:** 96/96 tests pass, typecheck and build clean, local UI checked in a browser. Published as a private claude.ai artifact (owner only). Live sync against real account storage is **not yet verified**: the browser used for checks was not signed in to claude.ai.

## Owner decision
The owner chose the GitHub app as the single line to keep developing, with the old build's cross-device sync ported in. The plain-JS artifact build (Drive handoffs `HANDOFF_v0.1.0`…`v0.1.6_2026-12-07`) is frozen. It is still online, and its synced data is untouched.

## What changed
1. **Account sync** (`03_Source/src/sync/`). It is active only when `window.claude` exists, i.e. as a claude.ai artifact.
   - **Store layout:** one private document per model, `data/users/<id>/ssb_m_<modelId>` holding `{model, updatedAt}`. Tombstones are in `ssb_meta`, personal plans in `ssb_personal`.
   - **Rules** (`core.ts`, 9 tests):
     - The newest `updatedAt` wins.
     - On a device's first contact, a differing local copy that is not an untouched built-in is kept as "(from this device)".
     - Tombstones stop resurrection.
     - Plans get a three-way merge against the last synced base.
   - **Transport** (`account.ts`): the `AccountSync` class does a first read, merge and upload, then listens with `onSnapshot`. It retries on `unavailable` and reports quota or refusal.
     - Tested in `account.test.ts` with a fake store and two devices: download, edits and deletes both ways, the first-contact copy, offline resurrection, plans, and a full store.
   - **Store hook:** `useLibrary().setModelsFromSync` replaces models without an undo step, and clears undo history only if the open model changed remotely. Renaming a model now stamps `updatedAt`.
   - **Header:** shows the sync status in place of "Saved locally".
2. **Artifact-safe UI** (`03_Source/src/ui/host.tsx`):
   - In-app dialogs replace all 7 `confirm`/`prompt`/`alert` calls.
   - `download` uses the `downloads` capability inside claude.ai.
   - `printView` saves a printable HTML page there, because the frame blocks `window.print`.
   - The model-delete confirmation now says the model is removed from every device.
3. **Build and publish:** `index.html` has the `claude:search` description. The artifact declares `db`, `user` and `downloads`, with default rules. Publishing steps are in `CLAUDE.md`.

## Data from the old artifact
The old build saved models in its own format (different field names and calendar layout) inside its own artifact's private storage. They do not appear in the new artifact. If the owner has edited models there worth keeping, the follow-up is a one-time converter from that app's JSON export.

## To verify (owner, about 2 minutes)
1. Open the new artifact on a computer. The header should read "Synced to your Claude account".
2. Rename a model, then open the same link on a phone or tablet. The rename should appear, and edits there should come back.

## Open
- A converter for models made in the old app, if wanted.
- Owner questions about References 01–06.
- Playwright end-to-end tests.
- Optional history scrub.
