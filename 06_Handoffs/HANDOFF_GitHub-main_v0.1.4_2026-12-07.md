# School Schedule Builder — GitHub main handoff v0.1.4 (2026-12-07)

**From:** Claude (Claude Code, desktop) · **Supersedes:** `HANDOFF_v0.1.3_2026-12-07.md` (in this folder)
**Status:** 82/82 tests pass, typecheck clean, checked in a browser. Not deployed.

## What changed
1. **The cloud session's work is merged into `main`.**
   - It came as the Drive bundle `School-Schedule_cycle-swap.bundle`, commit `b2e673a`: the cycle-wide class swap plus References 05 and 06.
   - The bundle was built on `cdc146f`, so it fast-forwarded with no conflicts.
   - Before merging, I reviewed the full diff for public-repo safety. The fixtures hold structure only, with no people or school names.
2. **Two follow-up fixes:**
   - With "Always rename" on, swap + rename is now a single model update, so one Ctrl+Z undoes it. Before, it took two.
   - The swap drop highlight no longer covers the overlay label lane (`--lane`).

## Browser checks
- Existing saved libraries received Refs 05 and 06 automatically.
- On Ref 06 (Full cycle), I dropped Period 2 on Period 1:
  - All four days readjusted as expected, and the swap hint and rename bar appeared.
  - Rename restored the name order.
  - Two undos restored the original.
- With auto-rename on, the block colors traded places (class identity moved), and one undo restored them. The preference was reset afterwards.

## Two parallel builds: owner decision still needed
- **This repo** (TypeScript/React, GitHub) is the main line.
- **The other build** is a plain-JS single-file app, published as a private claude.ai artifact (Drive handoffs `HANDOFF_v0.1.0`…`v0.1.6_2026-12-07`).
  - It has features not yet here: add/remove/name cycle days, per-day edits on its Cycle tab, guided setup with lunch-window rules, feedback, and cross-device sync through claude.ai account storage.
  - The owner should pick one line. Porting sync changes data storage and needs approval.
- **Handoff naming:** both lines used v0.1.x numbers, so names collide in Drive (two `v0.1.1`, two `v0.1.2`). GitHub-line handoffs now use the `HANDOFF_GitHub-main_` prefix.

## Open
- The owner questions about References 01–06 (see the v0.1.1 and v0.1.3 handoffs).
- Optional: scrub the reference images from the git history. This needs a force-push and the owner's approval.
- Playwright end-to-end tests in CI.
