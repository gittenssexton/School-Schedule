# School Schedule Builder — handoff v0.1.1 (2026-12-06)

**From:** Claude (Claude Code, desktop) · **Supersedes:** `HANDOFF_v0.1.0_2026-12-06.md`
**Work orders:** `00_Requirements/School_Schedule_Builder_Claude_Handshake.md` plus the GitHub supplemental handshake (GitHub for code, Drive for requirements, references, design and handoffs)
**Status:** working MVP prototype. 57/57 tests pass, and the UI was checked in a browser. Not deployed, and no production deployment is authorized.

## Sources of truth
- **Code (authoritative):** https://github.com/gittenssexton/School-Schedule (branch `main`, **public**)
- **Requirements, references, handoffs:** Google Drive https://drive.google.com/drive/folders/1GG9-dfaPZjb2gO-g-Qxwh6mnELPdfsn9
- Start with `CLAUDE.md` (agent rules), `ROADMAP.md`, `CHANGELOG.md` and `03_Source/README.md` (architecture and fixture manifest).

## What changed since v0.1.0
1. **GitHub set up:** root `README.md`, `CLAUDE.md`, `ROADMAP.md`, `CHANGELOG.md`, and GitHub Actions CI (typecheck, test, build) at `.github/workflows/test.yml`.
2. **Public-repo hygiene:** the reference images (`01_Reference_Schedules/`) and the release zip (`05_Releases/`) are untracked and gitignored. They remain locally and belong in Drive. *Note:* they are still present in the first commit (`4627086`) of the public history. They contain no student data or school names, but removing them from history would require a force-push, which needs the owner's approval.
3. **Overlays (owner request):** time bands such as breakfast, lunch waves, recess, snack or duty, drawn over the timeline. Each targets chosen groups and weekdays (or cycle days). Each either leaves instruction unchanged or subtracts the overlapping minutes from the blocks underneath. Lunch overlays feed the cafeteria checks. They are edited in Setup → Overlays (with presets) and toggled from the top bar. A new block type, `breakfast`, was added. There are 5 new tests.

## Requirement status
| Requirement (handshake §2/§4) | Status |
|---|---|
| Create, rename, duplicate, delete, reorder and resize blocks of all listed types plus custom | Implemented, tested |
| Height strictly proportional to minutes; zoom for short blocks | Implemented, tested (geometry test plus visual check) |
| Passing time: global default, per-transition override, zero allowed, insert/remove | Implemented, tested |
| Downstream shift on resize; never compress; hard anchors; exact overflow/gap reports; visible invalid draft | Implemented, tested |
| Recurrence: fixed, rotation, dropped days, custom sequences, weekday templates, cycle-day templates | Implemented, tested |
| Multiple independent cycles; anchor date; separate pause/advance per weekend/holiday/snow/special; resets | Implemented, tested |
| Multi-group timelines; teacher availability; cafeteria windows and capacity | Implemented, tested |
| Lunch standalone or nested; staggered audiences; rotating lunch position; net instruction | Implemented, tested |
| Overlays (breakfast, lunch waves, recess, duty) | Implemented, tested, checked in browser |
| Min/max instruction per class per day/week/cycle (net minutes) | Implemented, tested |
| Today view: date, cycle position, date-only override, revert, exceptions | Implemented, tested, checked in browser |
| Class identity designer | Implemented; export/import persistence tested |
| Setup wizard; model library; scenario comparison; JSON import/export | Implemented, checked in browser; import validation tested |
| Personal planner, kept separate from school data | Implemented, checked in browser. Partial: segments are placed in order, not dragged |
| Print/PDF and CSV | Implemented. Print not yet checked on paper |
| Undo/redo, autosave, reload | Implemented, checked in browser |
| Automated end-to-end UI tests | Not started (Playwright suggested) |
| Room/enrollment/SIS, optimization, scoring, shared accounts, full-year totals | Deferred (§7: not approved) |

## Completed tests
`04_Testing/test_results_2026-12-06.txt` holds the verbose output: **57 passed**. It covers every engine acceptance test in handshake §6 (downstream +15/−3, 14:00 overflow, intermediate anchor, 90-minute lunch block giving 60 minutes, 1.5× geometry, independent cycles and snow pause/advance, four-grade cafeteria, teacher unavailability, override isolation, identity persistence, invalid inputs and duplicate IDs). It also covers numeric checks of every printed time and rotation cell in the four references, and the overlay rules.
Browser checks this session: resize shifting later blocks, invalid draft, undo, date override isolation, snow-day rotation, every tab, setup wizard, overlay rendering per group, and the overlay toggle.

## Architectural decisions
- TypeScript + React + Vite, with no other runtime libraries. The engine is pure and separate from the UI. Start times are derived, never stored.
- A rotation sequence entry is `{classId | null, note?}`, which allows dropped days and per-day notes.
- Ref 03 uses a **weekday** cycle because its columns are printed Mon–Fri. All others use counter cycles.
- Cafeteria capacity is counted in *groups at once*. A seat count would need enrollment data, which is out of scope.
- Instructional totals use the worst-case staggered-lunch audience.
- Before an anchor date, cycles count backwards and ignore resets.
- Overlays are a separate model layer rather than blocks, so they can span several blocks and groups without changing layout. Ones that take instruction time act as whole-audience cuts. The model version stays 1 because `migrate()` fills `overlays: []` for older saves.
- Storage is localStorage (`ssb.library.v1`, `ssb.personalPlans.v1`, plus UI prefs `ssb.tab` and `ssb.overlays`).

## Unresolved issues
**Owner questions about the reference schedules:**
1. Ref 02, slot 4: is there a third lunch at 11:45–12:15?
2. Ref 03, Block 4: where does lunch go?
3. Ref 04, Day 3: is "F" then "G" a typo for "G"/"G"?
4. Ref 04: are C and G planning periods?
5. Ref 01: what is the 2-hour homeroom for, and which classes meet in Blocks 1–6?

**Known limitations:**
- During drag-resize only the dragged block previews; there is no drop indicator.
- The cafeteria lane gets narrow with four or more groups.
- There is no check for one teacher teaching two groups at once.
- Overlay labels can partly cover block labels where they overlap.
- Saved demo models from before overlays existed get an empty overlay list. Only a freshly seeded demo includes the sample breakfast and recess overlays.

## Recommended next steps
1. Get the owner's answers to the five questions, then update the fixtures and tests.
2. Short educator interview (handshake §7 guide).
3. Add Playwright end-to-end tests for the main flows and wire them into CI.
4. Polish: live downstream preview while dragging, a drop indicator, overlay label placement, checking print on paper.
5. Optional, owner decision: scrub the reference images from the git history.
