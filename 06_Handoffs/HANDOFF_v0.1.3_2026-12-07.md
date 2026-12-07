# School Schedule Builder — handoff v0.1.3 (2026-12-07)

**From:** Claude (cloud session, working from the owner's phone) · **Supersedes:** `HANDOFF_v0.1.2_2026-12-06.md`
**Status:** 82/82 tests pass, typecheck and build clean, new UI checked in a browser (Playwright, Chromium). Not deployed.

## What changed
1. **Cycle-wide class swap.** This is the owner's request: "edit a week schedule at once. When I drag a class and move it it automatically readjusts the rest of the cycle… asks to rename the class in the new order or you can just do it… it renames all classes."
   - **Drag:** in the Day builder's Full-cycle view, dropping a class on another class swaps the two classes on every day of the rotation (`swapClassesInCycle`).
   - **Rename:** a bar then offers to rename them to match the new order (`swapClassNames`: names and short labels only; colors and teachers stay with each class). "Always rename" is a per-device preference stored under `ssb.swapAutoRename`.
   - **Keyboard:** Alt+Shift+↑/↓.
   - **Old behavior kept:** the "Drag: Move time slots" switch restores slot reordering.
   - **Refused swaps:** a fixed block, two different rotations, or an empty slot each get an explanatory message, and nothing changes.
   - **Why rename matters:** in a pure shift rotation, swap followed by rename looks like no change. It is still meaningful because class identity (colors, teacher, planner notes) moves with the class.
   - **Browser check:** Ref 06, Day 1, Period 2 dropped on Period 1. All four days readjusted as expected. Rename made Day 1 read Period 1–4 again. Two undos restored the original. A drop on Lunch was refused. Alt+Shift+↑ worked. No page errors.
2. **Reference 05** (`fixtures/references.ts › reference05`) transcribes the "Daily Schedule" sheet:
   - 8 blocks with 2-minute passing.
   - The six-day letter rotation as in Ref 04.
   - An independent three-day lunch cycle (`cyL3`) selecting early/middle/late templates.
   - "Locker Time" stored as notes.
3. **Reference 06** (`reference06`) transcribes a four-day rotation of Periods 1–4:
   - Breakfast/Homeroom, Unified Arts A/B, Advisory and a 25-minute lunch at fixed times.
   - Passing time of 0, 2 or 3 minutes, as printed.
4. **Store:** new references are offered once to existing libraries (`addNewReferences`, `Library.seenFixtures`). `addModel` and `deleteModel` now keep that field.

## Open questions for the owner (new)
- **Ref 05:**
  - The last two blocks are 12:46–1:34 and 1:34–2:25: no passing time and a 51-minute final block. Typo for 1:36?
  - Day 4: is there Locker Time before E Lit Lab (11:24)?
  - Does the lunch rotation pause on snow days?
- **Ref 06:**
  - The morning has 3-minute passing and the afternoon 2-minute: is that intended?
  - Do Unified Arts A/B rotate subjects?
  - No dismissal time is printed.

The images are `Reference_05.png` and `Reference_06.png` in Drive `01_Reference_Schedules/` (not in this public repo).

## Parallel build: read this
The cloud session also built a separate plain-JS version (Drive `03_Source/School_Schedule_Builder_v0.1.x_source.zip`, published as a private claude.ai artifact). This repo is the main line. That build's one feature this repo lacks is **sync of models across the owner's devices through claude.ai account storage**, which lets the owner use the builder on phone, iPad and laptop. Porting that, or publishing this app's build as the artifact, is the owner's call. Do not develop both.

## Not done
- No push: the cloud session had read-only access to this public repo. The commit is delivered as a patch/bundle in Drive `06_Handoffs/` until GitHub is connected.
- No end-to-end test file was added to the repo for the swap. The Playwright check was run ad hoc. Adding `e2e/` with Playwright remains on the roadmap.
