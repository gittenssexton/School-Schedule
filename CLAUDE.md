# CLAUDE.md — working rules for AI agents on School Schedule Builder

## Sources of truth
- **GitHub (this repo)** is authoritative for application code: https://github.com/gittenssexton/School-Schedule
- **Google Drive workspace** holds requirements, reference schedules, design docs and agent handoffs: https://drive.google.com/drive/folders/1GG9-dfaPZjb2gO-g-Qxwh6mnELPdfsn9
- The spec is `00_Requirements/School_Schedule_Builder_Claude_Handshake.md`. The latest handoff is the newest file in `06_Handoffs/`; read it before starting.

## Hard rules
- This repo is **public**. Never commit real student data, identifiable school records, staff names, credentials, `.env` files or confidential material. Use fictional names (for example "Teacher A (fictional)").
- Reference schedule images stay in Drive (`01_Reference_Schedules/` is gitignored). Fixtures transcribe their *structure* only.
- Reproduce what the references actually show, not inferred school policy. Log unclear cells in the fixture's `ambiguities` instead of guessing.
- Do not deploy publicly, purchase services, change sharing permissions or rewrite git history without the owner's approval.
- Do not widen scope to items in handshake §7 (optimization, scoring, shared accounts, room or student scheduling) without the owner's approval. Leave model hooks instead.
- Don't claim something works until `npm test` passes and you have checked the UI in a browser.

## Commands (run in `03_Source/`)
```
npm install
npm run dev        # http://localhost:5199
npm test           # Vitest: engine acceptance tests + reference fixtures
npm run typecheck  # tsc
npm run build
```
CI (`.github/workflows/test.yml`) runs typecheck, tests and build on every push and pull request.

## Architecture in one minute
- `src/engine/` is pure TypeScript with no React or DOM. All schedule logic lives here and is unit tested.
  - Times are **integer minutes since local midnight**; dates are **local ISO strings**; intervals are **half-open [start, end)**. Never convert bell times to UTC.
  - Templates store **durations and rules**; start times are **derived** by `layoutBlocks` (resolve.ts). Do not store computed start times.
  - Locked blocks (`locked` + `anchorStart`) never move. Conflicts become `ValidationIssue`s (error/warning/info) with rule, date, group, block, actual, expected and suggested fixes. Never silently compress.
  - Cycles (cycles.ts) are independent of each other and of the calendar, each with its own pause/advance rules and resets.
  - Overlays (`model.overlays`) are time bands that never move blocks. If `reducesInstruction` is set, they are subtracted from net instruction like whole-audience interruptions, and lunch overlays feed the cafeteria checks.
  - Typed or keyboard time edits go through `setBlockTimes`/`nudgeBlock` (edit.ts). They change duration, passing time, the day start or a lock's anchor, and refuse a start before the previous block ends rather than shrinking it.
  - Date overrides are full copies of a template for one date and group; they must never change `model.templates`.
- `src/fixtures/` holds the four reference transcriptions, a fictional demo, and the setup-wizard model builder.
- `src/ui/` is React. `store.ts` holds the model library with undo/redo and debounced localStorage autosave. Personal plans use a separate storage key and must never change a model.
- The data model is in `src/engine/types.ts`. When you change the persisted shape, bump `MODEL_VERSION` and extend `migrate()` in `persist.ts`.

## Conventions
- Add or adjust a test in `engine.test.ts` / `fixtures.test.ts` for every engine behavior change. Fixture tests compare against the printed reference times.
- Day builder keyboard shortcuts live in `TemplateEditor.tsx` (`SHORTCUTS` table feeds the `?` help); keep the table in sync when adding keys.
- Keep UI controls functional; no decorative fake features (handshake §4).
- Commit messages: imperative subject, a body explaining why, and the `Co-Authored-By` trailer when an AI wrote the code.
- Update `CHANGELOG.md`, and add a new dated handoff in `06_Handoffs/` (also uploaded to Drive) at the end of each work session.
