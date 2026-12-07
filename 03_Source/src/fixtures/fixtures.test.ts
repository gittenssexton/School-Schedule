// Numeric verification of the four reference fixtures against the printed schedules.
import { describe, expect, it } from 'vitest';
import { reference01, reference02, reference03, reference04, reference05, reference06 } from './references';
import { resolveTemplate, resolveDate } from '../engine/resolve';
import { fmt12 } from '../engine/time';
import { modelIssues } from '../engine/validate';
import type { Model, ResolvedDay } from '../engine/types';

const rows = (d: ResolvedDay) => d.blocks.map((b) => `${b.label}|${fmt12(b.start)}-${fmt12(b.end)}`);
const atCycleDay = (m: Model, tplId: string, cycleId: string, day: number) =>
  resolveTemplate(m, m.templates.find((t) => t.id === tplId)!, { [cycleId]: day });
const classesOn = (m: Model, d: ResolvedDay) => d.blocks.map((b) => m.classes.find((c) => c.id === b.classId)?.short ?? '-');

describe('Reference 01 — extended homeroom', () => {
  const m = reference01();
  const d = resolveTemplate(m, m.templates[0], {});
  it('matches printed times', () => {
    expect(rows(d)).toEqual([
      'Students Enter|7:30-7:30',
      'Homeroom|7:45-9:45',
      'Block 1|9:45-10:15',
      'Block 2|10:15-10:45',
      'Block 3|10:45-11:45',
      'Block 4|11:45-12:45',
      'Block 5|12:45-1:20',
      'Block 6|1:20-1:55',
      'Homeroom|1:55-2:00',
      '1st Round Buses|2:00-2:00',
      '2nd Round Buses|2:05-2:05',
    ]);
  });
  it('staggered lunches inside Block 3', () => {
    const b3 = d.blocks[4];
    expect(b3.children.map((c) => `${c.label} ${fmt12(c.start)}-${fmt12(c.end)}`)).toEqual(['1st Lunch 10:45-11:15', '2nd Lunch 11:15-11:45']);
    expect(b3.netByAudience).toEqual({ '1st Lunch': 30, '2nd Lunch': 30 });
  });
  it('has no errors (only the intentional anchored gaps)', () => {
    expect(d.issues.filter((i) => i.severity !== 'info')).toEqual([]);
    expect(modelIssues(m)).toEqual([]);
  });
});

describe('Reference 02 — six-day rotation', () => {
  const m = reference02();
  it('matches printed bell times', () => {
    expect(rows(atCycleDay(m, 't_r2', 'cy6', 1))).toEqual([
      'Homeroom|7:35-7:50', 'Slot 1|7:50-8:40', 'Slot 2|8:40-9:55', 'Slot 3|9:55-10:45',
      'Slot 4|10:45-12:15', 'Slot 5|12:15-1:05', 'Slot 6|1:05-1:55', 'Homeroom|1:55-2:00',
    ]);
  });
  it('matches the printed rotation grid for all six days', () => {
    const printed = [
      '1 2 3 4 5 6', '2 3 4 5 6 1', '3 4 5 6 1 2', '4 5 6 1 2 3', '5 6 1 2 3 4', '6 1 2 3 4 5',
    ];
    for (let day = 1; day <= 6; day++) {
      const d = atCycleDay(m, 't_r2', 'cy6', day);
      expect(classesOn(m, d).slice(1, 7).join(' ')).toBe(printed[day - 1]);
    }
  });
  it('slot 4 lunches and 60 min net instruction', () => {
    const b = atCycleDay(m, 't_r2', 'cy6', 1).blocks[4];
    expect(b.children.map((c) => `${fmt12(c.start)}-${fmt12(c.end)}`)).toEqual(['10:45-11:15', '11:15-11:45']);
    expect(b.netMinutes).toBe(60);
  });
  it('a 75-minute block is 1.5x a 50-minute block', () => {
    const d = atCycleDay(m, 't_r2', 'cy6', 1);
    expect((d.blocks[2].end - d.blocks[2].start) / (d.blocks[1].end - d.blocks[1].start)).toBe(1.5);
  });
  it('dated: Mon 2026-12-07 is Day 1, following Monday is Day 6', () => {
    expect(resolveDate(m, 'g_78', '2026-12-07')!.cycleDays.cy6).toBe(1);
    expect(resolveDate(m, 'g_78', '2026-12-14')!.cycleDays.cy6).toBe(6);
  });
  it('no structural issues', () => expect(modelIssues(m)).toEqual([]));
});

describe('Reference 03 — five-day WIN week', () => {
  const m = reference03();
  it('matches printed bell times', () => {
    expect(rows(atCycleDay(m, 't_r3', 'cyWk', 1))).toEqual([
      'Homeroom|7:35-7:50', 'WIN|7:50-8:20', 'Block 1|8:20-9:10', 'Block 2|9:10-10:00',
      'Block 3|10:00-10:50', 'Block 4|10:50-12:20', 'Block 5|12:20-1:10', 'Block 6|1:10-2:00',
    ]);
  });
  it('matches the printed weekday grid', () => {
    const printed = ['1 2 3 4 5 6', '3 2 4 5 6 1', '4 2 5 6 1 3', '5 2 6 1 3 4', '6 2 1 3 4 5'];
    const dates = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'];
    dates.forEach((date, i) => {
      const d = resolveDate(m, 'g_win', date)!;
      expect(classesOn(m, d).slice(2).join(' ')).toBe(printed[i]);
    });
  });
  it('no issues', () => {
    expect(resolveDate(m, 'g_win', '2026-12-07')!.issues).toEqual([]);
    expect(modelIssues(m)).toEqual([]);
  });
});

describe('Reference 04 — lettered teacher schedule', () => {
  const m = reference04();
  const printed: Record<number, string[]> = {
    1: ['A 8:20-9:10', 'B 9:10-10:00', 'C 10:00-10:50', 'E 10:50-11:25', 'D 11:25-11:55', 'L 11:55-12:25', 'D 12:25-12:55', 'F 12:55-1:40', 'G 1:40-2:25'],
    2: ['B 8:20-9:10', 'C 9:10-10:00', 'D 10:00-10:50', 'L 10:50-11:20', 'F 11:20-12:20', 'E 12:20-12:55', 'G 12:55-1:40', 'A 1:40-2:25'],
    3: ['C 8:20-9:10', 'D 9:10-10:00', 'F 10:00-10:50', 'E 10:50-11:25', 'F 11:25-11:55', 'L 11:55-12:25', 'G 12:25-12:55', 'A 12:55-1:40', 'B 1:40-2:25'],
    4: ['D 8:20-9:10', 'F 9:10-10:00', 'G 10:00-10:50', 'L 10:50-11:20', 'A 11:20-12:20', 'E 12:20-12:55', 'B 12:55-1:40', 'C 1:40-2:25'],
    5: ['F 8:20-9:10', 'G 9:10-10:00', 'A 10:00-10:50', 'E 10:50-11:25', 'B 11:25-11:55', 'L 11:55-12:25', 'B 12:25-12:55', 'C 12:55-1:40', 'D 1:40-2:25'],
    6: ['G 8:20-9:10', 'A 9:10-10:00', 'B 10:00-10:50', 'L 10:50-11:20', 'C 11:20-12:20', 'E 12:20-12:55', 'D 12:55-1:40', 'F 1:40-2:25'],
  };
  for (let day = 1; day <= 6; day++) {
    it(`Day ${day} matches the printed column`, () => {
      const tplId = day % 2 ? 't_r4_odd' : 't_r4_even';
      const d = atCycleDay(m, tplId, 'cy6', day);
      const got = d.blocks.map((b) => `${m.classes.find((c) => c.id === b.classId)?.short} ${fmt12(b.start)}-${fmt12(b.end)}`);
      expect(got).toEqual(printed[day]);
      expect(d.issues).toEqual([]);
    });
  }
  it('notes for meetings and duty are preserved', () => {
    const d1 = atCycleDay(m, 't_r4_odd', 'cy6', 1);
    expect(d1.blocks[2].note).toBe('Curriculum Meeting');
    const d3 = atCycleDay(m, 't_r4_odd', 'cy6', 3);
    expect(d3.blocks[0].note).toBe('6Y Team Meeting');
    expect(d3.blocks[5].note).toBe('Lunch Duty');
    expect(d3.blocks[3].note).toBe("Rest of Team's Lunch Duty");
  });
  it('template is selected by cycle day', () => {
    // anchor 2011-09-06 (Tue) = Day 1; Wed = Day 2
    expect(resolveDate(m, 'g_t', '2011-09-06')!.templateId).toBe('t_r4_odd');
    expect(resolveDate(m, 'g_t', '2011-09-07')!.templateId).toBe('t_r4_even');
  });
  it('no structural issues', () => expect(modelIssues(m)).toEqual([]));
});

describe('Reference 05 — Daily Schedule, three-day lunch rotation', () => {
  const m = reference05();
  const printed: Record<number, string[]> = {
    1: ['A 8:22-9:10', 'B 9:12-10:00', 'C 10:02-10:50', 'L 10:52-11:22', 'E 11:24-11:54', 'D 11:56-12:44', 'F 12:46-1:34', 'G 1:34-2:25'],
    2: ['B 8:22-9:10', 'C 9:12-10:00', 'D 10:02-10:50', 'F 10:52-11:40', 'L 11:42-12:12', 'E 12:14-12:44', 'G 12:46-1:34', 'A 1:34-2:25'],
    3: ['C 8:22-9:10', 'D 9:12-10:00', 'F 10:02-10:50', 'E 10:52-11:22', 'G 11:24-12:12', 'L 12:14-12:44', 'A 12:46-1:34', 'B 1:34-2:25'],
    4: ['D 8:22-9:10', 'F 9:12-10:00', 'G 10:02-10:50', 'L 10:52-11:22', 'E 11:24-11:54', 'A 11:56-12:44', 'B 12:46-1:34', 'C 1:34-2:25'],
    5: ['F 8:22-9:10', 'G 9:12-10:00', 'A 10:02-10:50', 'B 10:52-11:40', 'L 11:42-12:12', 'E 12:14-12:44', 'C 12:46-1:34', 'D 1:34-2:25'],
    6: ['G 8:22-9:10', 'A 9:12-10:00', 'B 10:02-10:50', 'E 10:52-11:22', 'C 11:24-12:12', 'L 12:14-12:44', 'D 12:46-1:34', 'F 1:34-2:25'],
  };
  const tplFor = (lunchDay: number) => ['t_r5_early', 't_r5_mid', 't_r5_late'][lunchDay - 1];
  for (let day = 1; day <= 6; day++) {
    it(`Day ${day} matches the printed column`, () => {
      const lunchDay = ((day - 1) % 3) + 1;
      const d = resolveTemplate(m, m.templates.find((t) => t.id === tplFor(lunchDay))!, { cy6: day, cyL3: lunchDay });
      const got = d.blocks.map((b) => `${m.classes.find((c) => c.id === b.classId)?.short} ${fmt12(b.start)}-${fmt12(b.end)}`);
      expect(got).toEqual(printed[day]);
      expect(d.issues.filter((i) => i.severity === 'error')).toEqual([]);
    });
  }
  it('dated: the lunch template follows the three-day lunch cycle', () => {
    const ids = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14'].map((d) => resolveDate(m, 'g_ds', d)!.templateId);
    expect(ids).toEqual(['t_r5_early', 't_r5_mid', 't_r5_late', 't_r5_early', 't_r5_mid', 't_r5_late']);
  });
  it('2-minute passing, none before the last block', () => {
    const d = resolveDate(m, 'g_ds', '2026-12-07')!;
    expect(d.blocks.map((b) => b.passingBefore)).toEqual([0, 2, 2, 2, 2, 2, 2, 0]);
  });
  it('no structural issues', () => expect(modelIssues(m)).toEqual([]));
});

describe('Reference 06 — four-day rotation with Unified Arts', () => {
  const m = reference06();
  it('matches printed bell times', () => {
    expect(rows(atCycleDay(m, 't_r6', 'cy4', 1))).toEqual([
      'Breakfast / Homeroom|7:30-7:45', 'Slot 1|7:45-8:35', 'Slot 2|8:35-9:25', 'Unified Arts A|9:28-10:13',
      'Advisory|10:16-10:41', 'Lunch|10:43-11:08', 'Slot 3|11:10-12:00', 'Slot 4|12:00-12:50', 'Unified Arts B|12:52-1:37',
    ]);
  });
  it('matches the printed rotation grid for all four days', () => {
    const printed = ['P1 P2 P3 P4', 'P2 P3 P4 P1', 'P3 P4 P1 P2', 'P4 P1 P2 P3'];
    for (let day = 1; day <= 4; day++) {
      const sh = classesOn(m, atCycleDay(m, 't_r6', 'cy4', day));
      expect([sh[1], sh[2], sh[6], sh[7]].join(' ')).toBe(printed[day - 1]);
    }
  });
  it('lunch is 25 minutes and does not count as instruction', () => {
    const l = atCycleDay(m, 't_r6', 'cy4', 1).blocks[5];
    expect(l.end - l.start).toBe(25);
    expect(l.netMinutes).toBe(0);
  });
  it('no errors and no structural issues', () => {
    expect(atCycleDay(m, 't_r6', 'cy4', 1).issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(modelIssues(m)).toEqual([]);
  });
});
