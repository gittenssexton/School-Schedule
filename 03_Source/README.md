# School Schedule Builder — prototype v0.1.0

A browser-based, rule-driven school schedule modeling tool. It runs locally, needs no login and no paid services, and stores data only in the browser that uses it.

## Run, build, test

Requires Node 18+ (developed on Node 22.18).

```
cd 03_Source
npm install
npm run dev        # http://localhost:5199
npm test           # 52 engine + fixture tests (Vitest)
npm run build      # type-check + production build into dist/ (open via any static server)
```

Dependencies (exact): react 18.3.1, react-dom 18.3.1, vite 5.4.11, @vitejs/plugin-react 4.3.4, typescript 5.6.3, vitest 2.1.8.

## Architecture

```
src/engine/      pure scheduling engine — no React, fully unit tested
  types.ts       data model (versioned; integer minutes since local midnight; local ISO dates; half-open intervals)
  time.ts        clock/date math, interval subtraction
  resolve.ts     sequential layout with hard anchors, template selection, nested activities, net instruction
  cycles.ts      independent rotation cycles: anchor date, pause/advance rules, resets, weekday cycles
  edit.ts        immutable edit operations (resize, passing, lock, move, split, duplicate, nest…)
  validate.ts    teacher availability, cafeteria windows/capacity, structural model checks
  reports.ts     instructional totals per day/week/cycle, constraint checks, CSV
  persist.ts     export/import with validation + migration hook
  appearance.ts  class identity (colors, 8 patterns, 10 emblems, presets, readable text)
src/fixtures/    the six reference schedules + a fictional four-grade demo + setup wizard builder
src/ui/          React UI (store with undo/redo + autosave, timeline canvas, inspector, views)
```

### Core rules implemented in the engine
- **Layout is derived, not stored.** Each block stores a duration and optional passing-before time. Start times are computed in order, so changing one duration moves every later block by the same amount. Nothing else ever gets shorter to make room.
- **Hard anchors.** A locked block keeps its start time. If earlier blocks run long, the overlap is an *error* with exact minutes and suggested fixes. If they end early, the gap is reported as *info*. A day's hard stop works the same way. A draft with errors stays visible but is labeled "Invalid draft".
- **Nested activities** (such as lunch inside a period) sit within the parent block without splitting it. Each one can have an *audience*, such as "1st Lunch" or "2nd Lunch". Net instruction and instructional segments are computed per audience. Totals use the worst-case audience.
- **Cycles** are independent of each other and of the calendar. Each has its own length, anchor date, school weekdays, and pause/advance rules for weekends, holidays, snow days and special days, plus explicit resets. "Weekday" cycles exist for schedules that really are tied to Mon–Fri.
- **Recurrence:** a block can hold a fixed class, a rotation (class by cycle day, with dropped days and per-day notes), or a label only. A day template is picked by cycle day, by weekday, as the default, or manually for special days. A nested activity's position can rotate on its own cycle, such as lunch order.
- **Date overrides** copy the day for one date and group. The master template is never touched. "Revert to master" deletes the copy.
- **Personal lesson plans** are kept in a separate localStorage key (`ssb.personalPlans.v1`) and never change a model.

### Data model (main entities)
`Model { settings, groups, teachers, classes, cycles, templates, calendar, overrides, fixture? }`. Each `DayTemplate` holds `TemplateBlock[]`, each block holds `EmbeddedActivity[]`, and `ResolvedDay` / `ResolvedBlock` are derived per date. See `src/engine/types.ts`. The export file wraps the model as `{format:'school-schedule-builder', formatVersion:1, model}`.

## Fixture manifest

| Fixture | Source | Test |
|---|---|---|
| Ref 01 — Extended homeroom day | `01_Reference_Schedules/Reference_01.webp` | `fixtures.test.ts › Reference 01` |
| Ref 02 — 7th & 8th six-day rotation | `01_Reference_Schedules/Reference_02.webp` | `› Reference 02` (bells + full 6×6 grid) |
| Ref 03 — Five-day WIN week | `01_Reference_Schedules/Reference_03.webp` | `› Reference 03` (bells + full weekday grid) |
| Ref 04 — 2011 Term 1 lettered teacher schedule | `01_Reference_Schedules/Reference_04.png` | `› Reference 04` (all six day columns) |
| Ref 05 — Daily Schedule, 3-day lunch rotation | `01_Reference_Schedules/Reference_05.png` | `› Reference 05` (all six day columns, lunch cycle, passing) |
| Ref 06 — Four-day rotation with Unified Arts | `01_Reference_Schedules/Reference_06.png` | `› Reference 06` (bells + full 4-day grid) |
| Demo — Four grades, shared cafeteria | fictional | engine acceptance tests |

Each fixture's assumptions and ambiguities are stored in the model (`fixture.assumptions` and `fixture.ambiguities`) and shown under Model library → Fixture notes.
