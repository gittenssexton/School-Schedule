# Changelog

All notable changes to this project are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow semantic versioning.

## [Unreleased]
### Added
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
