# School Schedule Builder — handoff v0.1.2 (2026-12-06)

**From:** Claude (Claude Code, desktop) · **Supersedes:** `HANDOFF_v0.1.1_2026-12-06.md` (read it for the full requirement table, decisions and open questions; everything there still holds unless noted here)
**Status:** working MVP prototype. 64/64 tests pass, and the new feature was checked in a browser. Not deployed.

## What changed since v0.1.1
**Keyboard commands and inline editing (owner request: "allow keyboard commands to delete and rename and change times. times labels").**
In the Day builder, with a block selected (click it, Tab to it, or press ↑/↓):

| Key | Action |
|---|---|
| ↑ / ↓, Home / End | Select previous / next / first / last block |
| F2 or Enter | Rename inline (also double-click the block name) |
| T | Type start and end times inline (also double-click the time label) |
| + / − | End time 5 min later / earlier; later blocks shift |
| [ / ] or Alt+← / → | Move the start 5 min earlier / later, keeping the length |
| Shift + the above | 1-minute steps |
| Alt+↑ / ↓ | Reorder |
| L | Lock / unlock (hard anchor) |
| Ctrl+D | Duplicate |
| Del / Backspace | Delete (toast reminds Ctrl+Z) |
| Esc | Cancel edit / clear selection |
| ? | Shortcut list |

The inspector also has **Starts / Ends** time fields.

**Live drag preview** (closes the v0.1.1 limitation "only the dragged block previews; there is no drop indicator"):
- **Resize:** the blocks after the dragged one shift live, up to the next locked block, mirroring `layoutBlocks`. A readout shows the end time, the length and the change, and turns red when it would overrun a locked block. Shift still gives 1-minute steps, now in the preview too.
- **Reorder:** a blue drop line, labelled with the block it will follow, shows where the block will land. Dropping it back in place makes no change and adds no undo step.
- **Code:** this is UI only (`Timeline.tsx`: `resizeDelta`, `dropIndex`, `blockTitle`). The engine is unchanged.

**Shortcuts in Full-cycle view** (closes the earlier limitation "shortcuts act on the first column"):
- `TemplateEditor` remembers the column of the selection (`selCol` / `activeCol`). The highlight, F2/T inline editors and the inspector's resolved times use that column.
- ←/→ move between cycle days (Alt+←/→ still nudges).
- Edits still apply to the shared template.

**Overlay label lane** (closes the v0.1.1 limitation "overlay labels can partly cover block labels"):
- Any column with visible overlays gets a 76px lane on the right (`OVERLAY_LANE`). The translucent band still tints the blocks it covers, while the name and time sit in the lane beside a colored bar.
- `layoutOverlayTags` (`src/ui/overlayLayout.ts`, pure, 3 tests) stacks tags so they never collide and puts time-overlapping bands in side-by-side bar slots.
- Blocks, passing strips, markers and the hard-stop line stop at the lane via the CSS variable `--lane`.

## Decisions
- Typed times use school-style parsing (`parseTime(txt, true)`: "1:20" means 1:20 pm); "13:20" and "1:20 pm" also work.
- `setBlockTimes` (engine/edit.ts) turns a start/end into template edits without storing start times:
  - The end sets the duration.
  - On a locked block, the start moves the anchor.
  - On the first block, the start moves `dayStart`.
  - Otherwise, the start sets `passingBefore`.
- A start earlier than the previous block's end is **refused** with an explanatory message, consistent with "never silently compress".
- Shortcuts are ignored while focus is in an input, select or textarea. The `SHORTCUTS` table in `TemplateEditor.tsx` drives the `?` help.

## Tests
- 4 new engine tests cover `setBlockTimes` and `nudgeBlock`. Full output is in `04_Testing/test_results_2026-12-06.txt`.
- Browser checks (cycle view, Ref 02 six days): click in Day 3 puts F2's editor in Day 3; → moves to Day 4 and T opens there; + from Day 4 updates all six days; undo.
- Browser checks (overlay lane): the Day builder and Compare grades (four lanes, none on the cafeteria column); the tags fit without truncation.
- Browser checks (drag preview): later blocks shift during a resize, and the commit matches the preview; the locked-overrun warning; the drop line, with the move matching it; a drop in place makes no change.
- Browser checks (keyboard): select; + and ] shifting later blocks; [ refused with a toast; Del, then Ctrl+Z; F2 rename; T with typed times; invalid time text error; double-click on the time label; the ? modal.

## Known limitations (new)
- The overlay lane widens each column by 76px, so Compare grades with four grades scrolls sideways on narrower screens.
- The inline editor can partly cover the block's class name on short blocks.
- There are no end-to-end tests for the shortcuts yet (Playwright is still the recommended next step).

## Still open
- The five reference questions and the optional history scrub from v0.1.1 are unchanged.
