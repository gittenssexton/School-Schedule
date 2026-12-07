# Development roadmap

Stages follow the development sequence in handshake §5. Status reflects what has been tested, not only what has been written.

## Stage 1 — Requirements and fixtures ✅
- [x] Read the work order and the four reference screenshots
- [x] Transcribe them into versioned fixtures with source, assumptions and ambiguities
- [ ] Owner answers to the five open fixture questions (see the latest handoff)

## Stage 2 — Pure scheduling engine ✅
- [x] Interval math, sequential layout, passing time, hard anchors, overflow/gap reporting
- [x] Independent cycles with anchors, pause/advance rules and resets; weekday cycles
- [x] Nested activities with per-audience net instruction
- [x] Teacher availability, cafeteria windows and capacity, min/max instruction checks
- [x] Date overrides; import/export validation and migration hook

## Stage 3 — Visual editor ✅
- [x] Proportional timeline canvas with drag resize/reorder and keyboard alternatives
- [x] Inspector, recurrence editor, nested activity editor, locks
- [x] Class identity designer
- [x] Model persistence (autosave), undo/redo, Today view with overrides

## Stage 4 — Multi-grade, reports, planner, I/O ✅ (polish pending)
- [x] Grade comparison with cafeteria occupancy
- [x] Net instructional reports, CSV, print stylesheet
- [x] Personal lesson planner (separate storage)
- [x] Setup wizard, model library, scenario comparison
- [ ] Check print/PDF output on paper
- [ ] Automated end-to-end UI tests (Playwright suggested)

## Stage 5 — Delivery 🔄
- [x] Runnable source, README, CLAUDE.md, changelog, handoff, screenshots
- [x] CI: typecheck, test, build
- [ ] Owner review session and educator interview (handshake §7 guide)

## Next (v0.2 candidates — owner to prioritize)
- Live preview of downstream blocks during drag; drop-insertion indicator
- Teacher double-booking detection across groups
- IndexedDB storage for large models; multi-tab conflict handling
- Static build that can be opened without Node
- Better small-block readability (side labels at low zoom)

## Not approved — do not build without owner sign-off (handshake §7)
Automatic optimized schedule generation, formal schedule scoring, team collaboration or shared accounts, full-year instructional totals, room assignment, and student-level elective scheduling.
