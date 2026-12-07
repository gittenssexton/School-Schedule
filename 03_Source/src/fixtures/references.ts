// Transcriptions of the owner's four reference schedules (01_Reference_Schedules/).
// Observed structures only; unclear cells are logged in `fixture.ambiguities` rather than guessed.
import type { Model } from '../engine/types';
import { hm } from '../engine/time';
import { baseModel, blk, cls, counterCycle, fixed, rot, tpl } from './helpers';

// ---------------------------------------------------------------- Reference 01
export function reference01(): Model {
  const m = baseModel('fx_ref01', 'Ref 01 — Extended homeroom day', {
    description: 'Single-day schedule with extended homeroom, staggered lunches inside Block 3, and staggered bus rounds.',
    fixture: {
      source: '01_Reference_Schedules/Reference_01.webp',
      transcribed: '2026-12-06',
      assumptions: [
        'Times printed without am/pm; 1:20–2:05 read as afternoon.',
        'No passing time between blocks (every printed end time equals the next start).',
        '"Students Enter", "1st Round Buses" and "2nd Round Buses" are point-in-time events (0 min), locked at their printed times.',
        '1st Lunch / 2nd Lunch are alternative lunch groups nested inside Block 3, not consecutive periods for the same students.',
      ],
      ambiguities: [
        'Which classes meet in Blocks 1–6 is not shown; blocks are unassigned placeholders.',
        'Purpose of the 2-hour homeroom (delayed opening, assembly, testing?) is not stated.',
        'The 15 minutes between Students Enter (7:30) and Homeroom (7:45) is unlabeled; shown as an anchored gap.',
      ],
    },
  });
  m.groups = [{ id: 'g_school', name: 'Whole school' }];
  const lunch = (id: string, label: string, offset: number) => ({ id, label, kind: 'lunch' as const, offset, duration: 30, audience: label });
  m.templates = [
    tpl('t_r1', 'Extended homeroom day', 'g_school', hm(7, 30), [
      blk('r1_enter', 'Students Enter', 'arrival', 0, { lockAt: hm(7, 30) }),
      blk('r1_hr1', 'Homeroom', 'homeroom', 120, { lockAt: hm(7, 45) }),
      blk('r1_b1', 'Block 1', 'class', 30),
      blk('r1_b2', 'Block 2', 'class', 30),
      blk('r1_b3', 'Block 3', 'class', 60, { children: [lunch('r1_l1', '1st Lunch', 0), lunch('r1_l2', '2nd Lunch', 30)] }),
      blk('r1_b4', 'Block 4', 'class', 60),
      blk('r1_b5', 'Block 5', 'class', 35),
      blk('r1_b6', 'Block 6', 'class', 35),
      blk('r1_hr2', 'Homeroom', 'homeroom', 5),
      blk('r1_bus1', '1st Round Buses', 'dismissal', 0, { lockAt: hm(14, 0) }),
      blk('r1_bus2', '2nd Round Buses', 'dismissal', 0, { lockAt: hm(14, 5) }),
    ]),
  ];
  return m;
}

// ---------------------------------------------------------------- Reference 02
export const REF02_COLORS = ['#e8999a', '#f6c79d', '#fde39a', '#b8d9a8', '#a8c4f0', '#b4a6d6'];

export function reference02(): Model {
  const m = baseModel('fx_ref02', 'Ref 02 — 7th & 8th six-day rotation', {
    description: 'Six-day drop rotation of six classes; 75- and 90-minute blocks; staggered lunches nested in slot 4.',
    fixture: {
      source: '01_Reference_Schedules/Reference_02.webp',
      transcribed: '2026-12-06',
      assumptions: [
        'Classes are identified only by number (1–6); names are placeholders "Class 1"…"Class 6".',
        'Rotation rule observed: slot s on Day d shows class ((s − 1 + d − 1) mod 6) + 1.',
        'Colors follow the printed sheet: 1 red, 2 orange, 3 yellow, 4 green, 5 blue, 6 purple; identity follows the class, not the slot.',
        'No passing time (end = next start everywhere).',
        'Cycle anchor (Day 1) is set to Monday 2026-12-07 for demonstration only; weekends pause the cycle.',
      ],
      ambiguities: [
        'Slot 4 runs 10:45–12:15 (90 min) but only two lunches are printed (10:45–11:15, 11:15–11:45). Whether a third lunch group exists for 11:45–12:15 is not shown; modeled as two lunch groups with 60 min net instruction each.',
        'Real class names, teachers and room numbers are blank on the sheet.',
      ],
    },
  });
  m.groups = [{ id: 'g_78', name: '7th & 8th' }];
  m.classes = REF02_COLORS.map((c, i) => cls(`c${i + 1}`, `Class ${i + 1}`, String(i + 1), 'class', c));
  m.classes.push(cls('hr', 'Homeroom', 'HR', 'homeroom', '#d4d4d4'));
  m.cycles = [counterCycle('cy6', 'Six-day rotation', 6, '2026-12-07')];
  const ids = ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'];
  const seq = (slot: number) => Array.from({ length: 6 }, (_, d) => ids[(slot + d) % 6]);
  m.templates = [
    tpl('t_r2', 'Regular day', 'g_78', hm(7, 35), [
      blk('r2_hr1', 'Homeroom', 'homeroom', 15, { content: fixed('hr') }),
      blk('r2_s1', 'Slot 1', 'class', 50, { content: rot('cy6', seq(0)) }),
      blk('r2_s2', 'Slot 2', 'class', 75, { content: rot('cy6', seq(1)) }),
      blk('r2_s3', 'Slot 3', 'class', 50, { content: rot('cy6', seq(2)) }),
      blk('r2_s4', 'Slot 4', 'class', 90, {
        content: rot('cy6', seq(3)),
        children: [
          { id: 'r2_l1', label: '1st Lunch', kind: 'lunch', offset: 0, duration: 30, audience: '1st Lunch' },
          { id: 'r2_l2', label: '2nd Lunch', kind: 'lunch', offset: 30, duration: 30, audience: '2nd Lunch' },
        ],
      }),
      blk('r2_s5', 'Slot 5', 'class', 50, { content: rot('cy6', seq(4)) }),
      blk('r2_s6', 'Slot 6', 'class', 50, { content: rot('cy6', seq(5)) }),
      blk('r2_hr2', 'Homeroom', 'homeroom', 5, { content: fixed('hr') }),
    ], { dayEnd: hm(14, 0) }),
  ];
  return m;
}

// ---------------------------------------------------------------- Reference 03
export function reference03(): Model {
  const m = baseModel('fx_ref03', 'Ref 03 — Five-day WIN week', {
    description: 'Monday–Friday schedule: daily WIN block, Block 2 fixed to class 2, other five classes rotate by weekday.',
    fixture: {
      source: '01_Reference_Schedules/Reference_03.webp',
      transcribed: '2026-12-06',
      assumptions: [
        'Columns are calendar weekdays, so this model uses a weekday cycle (Mon=1 … Fri=5).',
        'Class 2 meets in Block 2 every day (fixed daily class); classes 1,3,4,5,6 rotate one position per weekday.',
        'Colors follow the sheet: 1 pink, 2 purple, 3 orange, 4 yellow, 5 green, 6 blue, WIN lavender.',
        'No passing time. School day 7:35–2:00.',
      ],
      ambiguities: [
        'Block 4 is 90 min (10:50–12:20) but no lunch is printed. Lunch placement is unknown, so none is modeled.',
        'No closing homeroom or dismissal row is shown; the day ends at 2:00 when Block 6 ends.',
        'How a missed weekday (holiday) affects the rotation is not shown; the weekday cycle simply skips that day.',
      ],
    },
  });
  m.groups = [{ id: 'g_win', name: 'Grade team' }];
  const colors: Record<string, string> = { c1: '#e8999a', c2: '#8f80c8', c3: '#f4b07a', c4: '#fdd96a', c5: '#9ec88a', c6: '#6f9fe6' };
  m.classes = Object.entries(colors).map(([id, c]) => cls(id, `Class ${id.slice(1)}`, id.slice(1), 'class', c));
  m.classes.push(cls('win', 'WIN', 'WIN', 'win', '#b6aee0'));
  m.classes.push(cls('hr', 'Homeroom', 'HR', 'homeroom', '#ffffff'));
  m.cycles = [{
    id: 'cyWk', name: 'Weekday', kind: 'weekday', length: 5, anchorDate: '2026-12-07', anchorDay: 1,
    weekdays: [1, 2, 3, 4, 5], rules: { weekend: 'pause', holiday: 'pause', snow: 'pause', special: 'pause' },
    dayLabels: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'],
  }];
  const rotating = ['c1', 'c3', 'c4', 'c5', 'c6'];
  const seq = (pos: number) => Array.from({ length: 5 }, (_, d) => rotating[(pos + d) % 5]);
  m.templates = [
    tpl('t_r3', 'Regular week', 'g_win', hm(7, 35), [
      blk('r3_hr', 'Homeroom', 'homeroom', 15, { content: fixed('hr') }),
      blk('r3_win', 'WIN', 'win', 30, { content: fixed('win') }),
      blk('r3_b1', 'Block 1', 'class', 50, { content: rot('cyWk', seq(0)) }),
      blk('r3_b2', 'Block 2', 'class', 50, { content: fixed('c2') }),
      blk('r3_b3', 'Block 3', 'class', 50, { content: rot('cyWk', seq(1)) }),
      blk('r3_b4', 'Block 4', 'class', 90, { content: rot('cyWk', seq(2)) }),
      blk('r3_b5', 'Block 5', 'class', 50, { content: rot('cyWk', seq(3)) }),
      blk('r3_b6', 'Block 6', 'class', 50, { content: rot('cyWk', seq(4)) }),
    ], { dayEnd: hm(14, 0) }),
  ];
  return m;
}

// ---------------------------------------------------------------- Reference 04
export function reference04(): Model {
  const m = baseModel('fx_ref04', 'Ref 04 — 2011 Term 1 lettered teacher schedule', {
    description: 'Teacher view of a six-day lettered rotation (A–G without E) with alternating odd/even day shapes, a split block around lunch, Literacy Lab, meetings and duty.',
    fixture: {
      source: '01_Reference_Schedules/Reference_04.png',
      transcribed: '2026-12-06',
      assumptions: [
        'This is one teacher\'s schedule. Letters A, B, C, D, F, G are rotating sections; "E" rows are the fixed Literacy Lab / Social Comp period.',
        'Shaded cells are non-teaching time. C and G are shaded on every day, so they are modeled as teacher planning (prep) periods; Lunch, meetings and duty are also shaded.',
        'Odd days (1, 3, 5) and even days (2, 4, 6) have different bell shapes, so two day templates are selected by cycle day.',
        'On odd days one section is split around lunch (11:25–11:55 and 12:25–12:55).',
        'Times printed without am/pm; 12:20 onward read as afternoon. No passing time.',
        'Header reads "Schedule 2011-2011"; transcribed as printed.',
      ],
      ambiguities: [
        'Day 3 split block: the sheet prints "F 11:25–11:55" and "G 12:25–12:55", while every other odd day repeats the same letter on both halves and the rotation predicts G for both. Transcribed exactly as printed (F then G); likely a typo in the original.',
        'Day 3 Social Comp cell has small text "Rest of Team\'s Lunch Duty"; stored as a note on that occurrence.',
        'Day 3 lunch is labeled "Lunch Duty" — modeled as a duty note on the lunch block.',
        'Whether C/G shading means planning, a duty, or another team\'s class is not stated.',
      ],
    },
  });
  m.groups = [{ id: 'g_t', name: 'Teacher (6Y team)' }];
  m.teachers = [{ id: 't1', name: 'Teacher A (fictional)', unavailable: [] }];
  m.classes = [
    cls('A', 'Section A', 'A', 'class', 0, { teacherId: 't1' }),
    cls('B', 'Section B', 'B', 'class', 1, { teacherId: 't1' }),
    cls('C', 'C (planning)', 'C', 'prep', '#bdbdbd'),
    cls('D', 'Section D', 'D', 'class', 4, { teacherId: 't1' }),
    cls('F', 'Section F', 'F', 'class', 3, { teacherId: 't1' }),
    cls('G', 'G (planning)', 'G', 'prep', '#bdbdbd'),
    cls('LL', 'Literacy Lab', 'E', 'class', 6),
    cls('SC', 'Social Comp', 'E', 'class', 7),
    cls('L', 'Lunch', 'L', 'lunch', '#bdbdbd'),
  ];
  m.cycles = [counterCycle('cy6', 'Six-day letter rotation', 6, '2011-09-06', {
    rules: { weekend: 'pause', holiday: 'pause', snow: 'pause', special: 'advance' },
  })];
  const n = null;
  // index = cycle day - 1; odd template uses entries 0,2,4; even uses 1,3,5
  m.templates = [
    tpl('t_r4_odd', 'Odd days (1, 3, 5)', 'g_t', hm(8, 20), [
      blk('o1', 'Period 1', 'class', 50, { content: rot('cy6', ['A', n, { classId: 'C', note: '6Y Team Meeting' }, n, 'F', n]) }),
      blk('o2', 'Period 2', 'class', 50, { content: rot('cy6', ['B', n, 'D', n, 'G', n]) }),
      blk('o3', 'Period 3', 'class', 50, { content: rot('cy6', [{ classId: 'C', note: 'Curriculum Meeting' }, n, 'F', n, 'A', n]) }),
      blk('o4', 'E period', 'class', 35, { content: rot('cy6', ['LL', n, { classId: 'SC', note: "Rest of Team's Lunch Duty" }, n, 'LL', n]) }),
      blk('o5a', 'Split block (1st half)', 'class', 30, { content: rot('cy6', ['D', n, 'F', n, 'B', n]) }),
      blk('o_l', 'Lunch', 'lunch', 30, { content: rot('cy6', ['L', n, { classId: 'L', note: 'Lunch Duty' }, n, 'L', n]) }),
      blk('o5b', 'Split block (2nd half)', 'class', 30, { content: rot('cy6', ['D', n, 'G', n, 'B', n]) }),
      blk('o6', 'Period 6', 'class', 45, { content: rot('cy6', ['F', n, 'A', n, { classId: 'C', note: '6Y Team Meeting' }, n]) }),
      blk('o7', 'Period 7', 'class', 45, { content: rot('cy6', ['G', n, 'B', n, 'D', n]) }),
    ], { selector: { kind: 'cycleDays', cycleId: 'cy6', days: [1, 3, 5] }, dayEnd: hm(14, 25) }),
    tpl('t_r4_even', 'Even days (2, 4, 6)', 'g_t', hm(8, 20), [
      blk('e1', 'Period 1', 'class', 50, { content: rot('cy6', [n, 'B', n, 'D', n, 'G']) }),
      blk('e2', 'Period 2', 'class', 50, { content: rot('cy6', [n, 'C', n, 'F', n, 'A']) }),
      blk('e3', 'Period 3', 'class', 50, { content: rot('cy6', [n, 'D', n, 'G', n, 'B']) }),
      blk('e_l', 'Lunch', 'lunch', 30, { content: fixed('L') }),
      blk('e4', 'Long block', 'class', 60, { content: rot('cy6', [n, 'F', n, 'A', n, 'C']) }),
      blk('e5', 'E period', 'class', 35, { content: fixed('LL') }),
      blk('e6', 'Period 6', 'class', 45, { content: rot('cy6', [n, 'G', n, 'B', n, 'D']) }),
      blk('e7', 'Period 7', 'class', 45, { content: rot('cy6', [n, 'A', n, 'C', n, 'F']) }),
    ], { selector: { kind: 'cycleDays', cycleId: 'cy6', days: [2, 4, 6] }, dayEnd: hm(14, 25) }),
  ];
  return m;
}
