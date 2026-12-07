# School Schedule Builder — handoff v0.1.0 (2026-12-06)

**From:** Claude (Claude Code, desktop) · **Work order:** `00_Requirements/School_Schedule_Builder_Claude_Handshake.md`
**Status:** working MVP prototype running locally. Not deployed anywhere, and no production deployment is authorized.

## Where things are (local: `C:\Users\Dave\Scheduler`)
| Path | Contents |
|---|---|
| `00_Requirements/` | Original handshake (unchanged copy from Drive) |
| `01_Reference_Schedules/` | Four original reference images (unchanged) |
| `03_Source/` | Runnable source and README with run, build and test commands, architecture and fixture manifest |
| `04_Testing/test_results_2026-12-06.txt` | Verbose Vitest output: 52 passed |
| `04_Testing/screenshots/` | Screenshots of the real UI taken during browser checks |
| `05_Releases/school-schedule-builder_v0.1.0_source.zip` | Source archive without node_modules/dist, plus the handshake and this handoff |
| `.claude/launch.json` | Dev-server launch config (`npm --prefix 03_Source run dev`, port 5199) |

Drive project folder: https://drive.google.com/drive/folders/1GG9-dfaPZjb2gO-g-Qxwh6mnELPdfsn9 — nothing has been uploaded yet. That Drive connector cannot add files to the folder, so the owner needs to upload a source ZIP (without `node_modules`) and this handoff by hand.

## Requirement status
| Requirement (handshake §2/§4) | Status |
|---|---|
| Create, rename, duplicate, delete, reorder and resize blocks of all listed types plus custom | Implemented, tested |
| Height strictly proportional to minutes; zoom for short blocks | Implemented, tested (geometry test plus visual check) |
| Passing time: global default, per-transition override, zero allowed, insert/remove | Implemented, tested |
| Downstream shift on resize; never compress; hard anchors; exact overflow/gap reports; visible invalid draft | Implemented, tested |
| Recurrence: fixed, rotation, dropped days, custom sequences, weekday templates, cycle-day templates | Implemented, tested |
| Multiple independent cycles; anchor date; separate pause/advance per weekend/holiday/snow/special; resets | Implemented, tested |
| Multi-group aligned timelines; teacher availability warnings; cafeteria windows and capacity | Implemented, tested |
| Lunch standalone or nested; staggered audiences; rotating lunch position; net instruction | Implemented, tested |
| Min/max instruction per class per day/week/cycle (net minutes) | Implemented, tested (engine); UI report checked |
| Today view: date, cycle position, active template, date-only override, revert, exceptions list | Implemented, tested (engine) and checked in browser |
| Class identity designer: 2 colors, 8 patterns, 10 emblems, placement, intensity, presets, auto-assign, color-only, grayscale preview | Implemented; persistence through export/import tested |
| Setup wizard | Implemented, checked in browser |
| Personal planner, kept separate from school data | Implemented, checked in browser. Partial: segments are minutes-in-order, not drag-placed |
| Model library: save, duplicate, rename, delete, compare totals and conflicts, JSON import/export with validation | Implemented; import validation tested |
| Print/PDF and CSV | Implemented (browser print stylesheet, CSV export). Print layout not yet checked on paper |
| Undo/redo, autosave, reload persistence | Implemented, checked in browser |
| Room assignment, enrollment, SIS, optimization, scoring, shared accounts, full-year totals | Deferred (§7: not approved) |

## Decisions log
- Stack: TypeScript + React + Vite, with no other runtime libraries. The engine is pure and kept separate from the UI.
- A rotation sequence entry is `{classId | null, note?}`, so a day can be dropped and a per-day note such as "6Y Team Meeting" stays on that occurrence.
- Ref 03 uses a **weekday** cycle because its columns are printed Mon–Fri. All others use counter cycles.
- Cafeteria capacity is counted in *groups at once*, where each lunch occurrence counts as one group. A seat count would need enrollment data, which is out of scope.
- When staggered lunch audiences differ, instructional totals use the worst-case audience.
- Before an anchor date, cycles count backwards and ignore resets. Resets work forward only.
- Storage is localStorage (`ssb.library.v1`, `ssb.personalPlans.v1`). IndexedDB is recommended if models get large.

## Known bugs and limitations
- While you drag-resize a block, only that block's height previews. Later blocks move when you release.
- Blocks are reordered by moving their middle point past a neighbor's middle point. There is no drop-insertion indicator yet.
- The cafeteria lane in Compare grades gets narrow when four or more groups eat at once.
- There is no conflict check for the same teacher teaching two groups at once. The only teacher check is the availability windows.
- Fixture cycle anchor dates are illustrative: Mon 2026-12-07, and 2011-09-06 for Ref 04.

## Ambiguities in the references (not guessed — details in each fixture)
1. Ref 02, slot 4 (10:45–12:15): only two 30-minute lunches are printed. Is there a third lunch group at 11:45–12:15?
2. Ref 03, Block 4 (90 min): no lunch is printed. Where does lunch go?
3. Ref 04, Day 3 split block: it prints "F" then "G", where the pattern predicts "G" for both. Is this a typo?
4. Ref 04: C and G are shaded every day and are treated as planning periods. Is that correct?
5. Ref 01: what is the 2-hour homeroom for, and which classes meet in Blocks 1–6?

## Suggested next steps for the next agent
1. Ask the owner the five questions above, then update the fixtures and their tests.
2. Run a short educator interview (handshake §7): fixed vs flexible rules, rotation interruptions, lunch capacity, instructional minimums, prep and shared staff, printing and daily exception workflows.
3. Polish: live downstream preview while dragging, a drop indicator, and checking print layout on paper.
4. Packaging: if authorized, a static build that can be opened without Node.
