# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow semantic versioning.

## [Unreleased]
### Added
- **Keyboard commands and inline editing in the Day builder:** F2/Enter renames the selected block, T opens typed start/end times, +/− change the end time, [ and ] (or Alt+←/→) move the start while keeping the length, Del/Backspace deletes (with an undo toast), L locks, Ctrl+D duplicates, arrows/Home/End select, Alt+↑/↓ reorder, ? lists every shortcut. Double-click a block's name to rename it or its time label to retype the times. The inspector gains Starts/Ends time fields. A start earlier than the previous block's end is refused with a message instead of silently shortening another class. Engine: `setBlockTimes` and `nudgeBlock` in `edit.ts`, with 4 new tests.
- **Live drag preview:** while you drag a block's bottom edge, the blocks after it move with it (stopping at the next locked block, which never moves). A readout shows the new end time, the length and the change, and it turns red if the change would run into a locked block. While reordering, a blue line shows where the block will land. Dropping a block back in its own place no longer adds an undo step.
- **Shortcuts in Full-cycle view:** keyboard commands and inline editors now act in the cycle-day column you clicked, not always the first one. ← / → move the selection to the previous or next cycle day, and the inspector shows that day's times and rotation. Edits still change the shared template, so every day updates.
- **Overlay label lane:** overlay names and times now sit in a narrow lane to the right of any column that shows overlays, beside a colored bar spanning the band. They no longer cover block names, times or nested lunches. Tags stack so they never overlap one another, and bands that overlap in time get side-by-side bars. Placement is in `src/ui/overlayLayout.ts`, with 3 tests.
- **Overlays:** time bands such as breakfast, lunch waves, recess, snack or duty, drawn translucently over the schedule columns. Each can be limited to certain grades and weekdays, and can either leave instruction unchanged or subtract the overlapping minutes from the classes underneath. Lunch overlays count in cafeteria checks. Edit them in Setup → Overlays and toggle them everywhere from the top bar. The demo model includes a breakfast and a Grade 5 recess overlay. New `breakfast` block type.
- Root `README.md`, `CLAUDE.md` (agent working rules), `ROADMAP.md` and this changelog.
- GitHub Actions CI: typecheck, tests and production build on every push and pull request.
### Changed
- Reference schedule images and release archives are no longer tracked in the public repo; they live in the Google Drive workspace.

## [0.1.0] — 2026-12-06
### Added
- Pure TypeScript scheduling engine: sequential layout with passing time, hard anchors with exact overflow/gap reporting, independent rotation cycles (counter and weekday) with pause/advance rules and resets, nested activities with per-audience net instruction, teacher availability and cafeteria window/capacity checks, min/max instructional minute reports, date overrides, and versioned JSON import/export with validation.
- React UI: proportional timeline canvas (drag and keyboard editing), block inspector with recurrence and nested-activity editors, Today view, grade comparison with cafeteria lane, class identity designer, setup wizard, reports with CSV and print, a private lesson planner, and a model library with scenario comparison. Undo/redo and local autosave.
- Fixtures transcribing the four reference schedules, plus a fictional four-grade demo.
- 52 Vitest tests covering every engine acceptance test in the handshake and a numeric check of each reference fixture.
