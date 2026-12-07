# SCHOOL SCHEDULE BUILDER — CLAUDE DEVELOPMENT HANDSHAKE
**Commissioned:** December 6, 2026  
**Status:** Authorized for prototype development and testing  
**Project folder:** https://drive.google.com/drive/folders/1GG9-dfaPZjb2gO-g-Qxwh6mnELPdfsn9  
**Parent:** 7th Grade Root Folder

## 1. Mission
Build a working browser-based, rule-driven school schedule modeling application for educators. The initial product is a visual schedule builder, not a student information system. It must support elementary, middle and high school structures without hardcoded school hours, grade counts, period counts or cycle lengths. The owner's middle school schedules are the first acceptance fixtures. Preserve original references; do not change unrelated Drive files. Use fictional identifiers for testing and do not ingest student records.

## 2. Owner-confirmed requirements
- Create, rename, duplicate, delete, reorder and resize time blocks: classes, homeroom, lunch, prep, WIN/intervention, recess, meetings, specials, passing time, dismissal and custom types.
- Every block has a start/end and duration; visual height is strictly proportional to elapsed minutes on a common time axis. Use zoom or accessible labels for short blocks, not distorted duration geometry.
- Optional passing time: global default plus per-transition overrides, including zero; no double counting. Allow inserting/removing passing time at any position.
- On lengthening or shortening a block, move everything downstream by the same delta by default. Never silently shorten other classes. Honor hard anchors: keep locked times unchanged and report resulting gaps/overlaps or infeasibility in the draft. Permit a visible invalid draft, but do not label it valid. Offer explicit manual resolution or a date-only change. Hard start and stop times are user-defined.
- Classes may recur at a fixed clock time, fixed slot, selected weekdays, every instructional day, selected cycle days, or a custom sequence of positions/times. Arbitrary positive cycle length; arbitrary mapping of classes to slots; dropped/extended blocks supported. Multiple independent cycles (e.g. six-day academics and two-day lunch) can coexist. Define an anchor date and cycle advancement rules independently for holidays, snow days, weekends and special days: pause, advance, or explicit reset/override. Do not assume a calendar weekday is a rotation day.
- School/grade/team schedules can coexist on aligned timelines. Teacher availability and cafeteria time windows are constraints. Individual teachers can create hypothetical schedules and private lesson-planning sub-blocks, without changing the master school schedule. Full enrollment, room assignment and SIS integration are outside MVP.
- Lunch can be a standalone event or a nested interruption inside an academic block, with exact start/end and net instruction calculated. Support different grade lunch orders, independent lunch cycles, staggered groups, cafeteria windows, optional capacity, cleanup/transition buffers and shared lunches if allowed. Default lunch duration 30 minutes, editable; do not describe this as an FDA legal mandate. Verify jurisdiction-specific guidance separately if claiming compliance.
- School-defined minimum/maximum instructional time per subject, with configurable measurement period (day, cycle, week). Count net instruction, not lunch, passing time or other interruptions. Warn when constraints are violated.
- Today's schedule: select date, show cycle position and active template, clone/override for date only; preview impacts, revert to master, flag exceptions. Snow days, delayed starts, assemblies, testing, early release and other special schedules must not accidentally rewrite the recurring template.
- Quick Stellaris-inspired class identity designer: choose primary and secondary colors, simple geometric pattern (solid, split, diagonal, stripes, dots, checker, cross, diamond), optional icon/shape, pattern placement and intensity. Use original generic geometric designs, not game assets. Identity belongs to class ID, not slot; persists across rotations. Provide instant preview, presets, auto-assignment, readable labels and grayscale-friendly rendering. Allow color-only mode.

## 3. Proposed implementation (agent may adapt with rationale)
Use a typed, local-first web app (e.g. TypeScript + React + Vite), no paid service or login needed for prototype. Separate pure scheduling engine from UI. Use integer minutes since local midnight and local ISO dates; avoid UTC conversion for bell times. Model IDs independently of display names. Persist versioned JSON in IndexedDB or local storage, with import/export, autosave, undo/redo and duplicate models. Include migration/version metadata and validation of imported files. Do not deploy publicly, purchase services, modify existing repositories, or change sharing permissions without owner authorization.

Suggested entities: SchoolConfig, Grade/Team, TeacherAvailability, ResourceAvailability, ClassDefinition, Appearance, RotationCycle, RecurrenceRule, DayTemplate, BlockOccurrence, EmbeddedActivity, DateException, PersonalPlan, Constraint, ValidationIssue. Store duration and placement rules, derive resolved occurrences for each date. Represent intervals as half-open [start,end); use stable IDs and explicit parent relationships. Nested activity occupies time within its parent and must not count twice. Separate academic identity from time slot, template from instance, and date override from template. Provide deterministic conflict reporting identifying rule, affected date/group/block, actual time, expected bounds and suggested manual fixes.

## 4. Interface and workflows
- Setup wizard: day boundaries, grade/team names, subjects, cycles, lunch windows, teacher availability, instructional time rules. All optional except enough data to build a valid day.
- Main canvas: daily and full-cycle views; synchronized time ruler; draggable/resizable blocks with keyboard and numeric alternatives; quick add, duplicate, split, nest, lock and reorder. Properties inspector shows exact times, duration, recurrence, group, availability, visual identity and warning status.
- Grade comparison: side-by-side grade timelines, shared cafeteria occupancy, teacher availability conflicts. Today view: date picker, rotation indicator, override/revert controls and current schedule.
- Personal planner: select class/date, add lesson segments inside net instructional time, retain private/local separation from school schedule.
- Model library: save alternative scenarios, duplicate, rename, compare instructional totals and conflicts, export JSON and printable schedule (browser print/PDF and CSV). Show actual data and working controls, no decorative fake functionality.

## 5. Development sequence
1. Read this work order and four original screenshots. Transcribe them into versioned fixtures; flag unclear cells instead of guessing. Record source filename and any assumptions. Reproduce observed structures, not inferred school policy.
2. Implement pure engine and tests for interval math, independent cycles, anchors, nested activities, constraint detection and date overrides.
3. Build functional visual canvas, property editor, recurrence editor, class identity designer, model persistence and today view.
4. Add multi-grade lunch/availability and net instructional reports, personal planner, printing/import/export. Verify four fixtures and run end-to-end tests.
5. Deliver runnable source, build instructions, test results, screenshots and a fresh handoff. Prioritize a fully working MVP over speculative features.

## 6. Acceptance tests
- 50-minute block increased to 65 minutes moves all unlocked following blocks +15 minutes; no other duration changes. Removing 3-minute passing interval shifts subsequent blocks -3 minutes.
- Hard dismissal at 14:00 plus 15-minute overflow produces exact warning; fixed anchor remains fixed; no hidden compression. Test underfill and conflict at intermediate hard anchor too.
- A 90-minute class containing 30-minute lunch at 11:15–11:45 displays an uninterrupted outer period with correct two instructional segments when applicable and totals 60 minutes instruction.
- A 75-minute block measures 1.5 times a 50-minute block at the same scale. Short passing intervals preserve geometry.
- Five-day fixed daily class and six-day rotating class can coexist; arbitrary slot sequences work. Six-day cycle wraps correctly. Snow-day pause and advance yield distinct correct next-day rotation; independent lunch cycle may use different cancellation rules.
- Four grades rotate 30-minute lunches through shared cafeteria windows; overlapping use exceeding configured capacity and out-of-window lunch produce warnings. Teacher unavailable during class produces warning.
- A one-date assembly override does not change tomorrow or the master template. Reset restores inherited schedule. Personal plan changes do not mutate school data.
- Class identity follows a moved class and survives reload/export/import; labels remain legible in print/grayscale.
- Verify reference schedules: extended homeroom/staggered events; six-day rotating blocks; five-day WIN structure; older lettered/split-block schedule with team/literacy/duty features. Derive exact names/times from supplied screenshots and log ambiguities. A fixture is not passed until visually and numerically compared.
- Test empty schedules, invalid inputs, zero passing, duplicate IDs, overlapping nested events, impossible constraints, undo/redo and reload.

## 7. Open decisions — do not silently elevate to approved scope
Automatic generation of multiple optimized schedules, formal schedule scoring, teaching-team collaboration, shared editable accounts, full-year instructional totals, room assignments and student-level elective scheduling have not been expressly approved. Provide model hooks where sensible; manual modeling with automatic downstream adjustments is the MVP. Do not hold MVP hostage to these decisions. Ask owner targeted questions after demonstrating working core. Research educator needs using a short interview guide: fixed vs flexible rules, rotation interruptions, lunch capacity, instructional minima, prep and shared staff, printing and daily exception workflows. Clearly distinguish owner requirements from recommendations.

## 8. Project organization and handoff
Use the project Drive folder as the shared source of truth. Proposed subfolders: 00_Requirements, 01_Reference_Schedules, 02_Design, 03_Source, 04_Testing, 05_Releases, 06_Handoffs. Keep this initial handshake at root. Store source as a versioned ZIP or repository link plus release artifact; avoid dumping dependency directories or secrets into Drive. Preserve references read-only; use unique filenames/version labels and never overwrite another agent's work without agreement.

Deliver README with run/build/test commands, dependency versions, architecture/data model, fixture manifest, executable prototype, source archive, test report, known bugs and limitations, decisions log, next-agent handshake with exact paths/links. Mark each requirement as implemented, tested, partial or deferred. Do not claim success without running tests and checking the actual UI. No production deployment authorized.
