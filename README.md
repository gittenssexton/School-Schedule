# School Schedule Builder

A browser-based, rule-driven school schedule modeling tool for educators. You build day templates on a visual timeline where every block's height is proportional to its length. You set up rotations that are independent of each other and of the calendar, nest lunches inside periods, preview any date, and make changes for one date only without touching the master schedule.

**Status:** v0.1.0 working prototype. It runs locally with no login, no server and no paid services. It is not deployed.

![Six-day rotation, full-cycle view](04_Testing/screenshots/ref02_full_cycle.jpg)

## Quick start

Requires Node 18+ (developed on Node 22).

```
cd 03_Source
npm install
npm run dev      # open http://localhost:5199
npm test         # engine + fixture tests (Vitest)
npm run build    # type-check + production build to 03_Source/dist
```

**Try it:** https://gittenssexton.github.io/School-Schedule/ (public copy built from `main`; it ships only fictional demo data and the structure of the reference schedules).

Run locally or from GitHub Pages, data is saved only in the browser you use (localStorage). Use **Model library → Export** to keep a JSON copy.

When the same build is opened as a claude.ai artifact, models and personal lesson plans also sync through the signed-in person's **private** Claude account storage, so the library follows them across phone, tablet and laptop. Nobody else, the artifact's owner included, can read another person's synced data. See "Publishing as a claude.ai artifact" in [CLAUDE.md](CLAUDE.md).

## What it does
- **Day builder:** create, duplicate, split, reorder, resize, lock and nest blocks of any type. Changing a block's length moves every later block by the same amount, and other classes never get shorter to make room. Locked times stay fixed, and any overrun is reported to the exact minute.
- **Rotations:** any cycle length, several cycles side by side (for example academic and lunch order), and separate pause/advance rules for weekends, holidays, snow days and special days.
- **Overlays:** breakfast, lunch waves, recess or duty drawn over the timeline for chosen grades and days. Each can be set to take instruction time or not.
- **Lunch:** standalone, or nested inside a period with staggered groups. Net instruction is calculated per group.
- **Today:** date picker, cycle position, date-only overrides, revert, and a list of exceptions.
- **Compare grades:** side-by-side timelines, cafeteria windows and capacity, teacher availability conflicts.
- **Classes & identity:** two colors, geometric patterns and emblems, presets, auto-assign, and a grayscale preview.
- **Reports:** net instructional minutes per day, week or cycle checked against each class's minimum and maximum, plus CSV export and print/PDF.
- **Lesson planner:** private lesson segments inside a period, stored separately from the school schedule.
- **Model library:** scenarios, duplicate, compare, and JSON import/export with validation.

## Repository layout

| Path | Purpose |
|---|---|
| `03_Source/` | Application source: engine, fixtures, UI, tests. See [03_Source/README.md](03_Source/README.md) |
| `00_Requirements/` | Copy of the development handshake (the spec) |
| `04_Testing/` | Latest test output and UI screenshots |
| `06_Handoffs/` | Agent handoff notes |
| `CLAUDE.md` | Working rules for AI agents developing this repo |
| `ROADMAP.md` | Development stages and next work |
| `CHANGELOG.md` | Release history |

Reference schedule images, design files and release archives live in the project's Google Drive workspace, not in this public repository.

## Privacy
This repository must never contain real student information, identifiable school records, credentials or confidential materials. Test data is fictional, and the app stores no student records.
