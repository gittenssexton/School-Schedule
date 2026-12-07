import { describe, expect, it } from 'vitest';
import type { DayTemplate, Model } from './types';
import { hm, fmt24, subtractIntervals, addDays, weekday } from './time';
import { layoutBlocks, resolveTemplate, resolveDate, netInstruction } from './resolve';
import { resizeBlock, setPassing, moveBlock, splitBlock, duplicateBlock, lockBlock, insertBlock, newBlock, removeBlock, setBlockTimes, nudgeBlock, swapClassesInCycle, swapClassNames } from './edit';
import { cycleDayOn } from './cycles';
import { cafeteriaIssues, modelIssues, teacherIssues } from './validate';
import { classTotals, resolveAllGroups } from './reports';
import { parseImport, exportModel, duplicateModel } from './persist';
import { baseModel, blk, cls, counterCycle, fixed, rot, tpl } from '../fixtures/helpers';
import { demoFourGrades } from '../fixtures/demo';
import { patternCSS, readableText } from './appearance';

function simpleDay(passing = 0): { model: Model; t: DayTemplate } {
  const model = baseModel('m', 'test');
  model.settings.defaultPassing = passing;
  model.groups = [{ id: 'g', name: 'G' }];
  const t = tpl('t', 'T', 'g', hm(8, 0), [
    blk('a', 'A', 'class', 50),
    blk('b', 'B', 'class', 50),
    blk('c', 'C', 'class', 50),
    blk('d', 'D', 'class', 50),
  ]);
  model.templates = [t];
  return { model, t };
}

const starts = (t: DayTemplate, passing: number) => layoutBlocks(t, passing).slots.map((s) => fmt24(s.start));
const durs = (t: DayTemplate, passing: number) => layoutBlocks(t, passing).slots.map((s) => s.end - s.start);

describe('interval math', () => {
  it('subtracts half-open intervals', () => {
    expect(subtractIntervals(0, 90, [[30, 60]])).toEqual([[0, 30], [60, 90]]);
    expect(subtractIntervals(0, 90, [[0, 30]])).toEqual([[30, 90]]);
    expect(subtractIntervals(0, 90, [[0, 90]])).toEqual([]);
    expect(subtractIntervals(0, 90, [[90, 120]])).toEqual([[0, 90]]); // touching, half-open
  });
  it('date helpers are local and stable', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(weekday('2026-12-07')).toBe(1); // Monday
    expect(addDays('2026-03-08', 1)).toBe('2026-03-09'); // DST change in US
  });
});

describe('acceptance: downstream adjustment', () => {
  it('50 -> 65 min moves all following unlocked blocks +15, no other duration changes', () => {
    const { t } = simpleDay(3);
    const before = layoutBlocks(t, 3).slots;
    const t2 = resizeBlock(t, 'b', 65);
    const after = layoutBlocks(t2, 3).slots;
    expect(after[0].start).toBe(before[0].start);
    expect(after[1].start).toBe(before[1].start);
    expect(after[1].end - after[1].start).toBe(65);
    expect(after[2].start - before[2].start).toBe(15);
    expect(after[3].start - before[3].start).toBe(15);
    expect(durs(t2, 3)).toEqual([50, 65, 50, 50]);
  });
  it('removing a 3-minute passing interval shifts subsequent blocks -3', () => {
    const { t } = simpleDay(3);
    const before = layoutBlocks(t, 3).slots;
    const t2 = setPassing(t, 'c', 0);
    const after = layoutBlocks(t2, 3).slots;
    expect(after[1].start).toBe(before[1].start);
    expect(after[2].start - before[2].start).toBe(-3);
    expect(after[3].start - before[3].start).toBe(-3);
  });
  it('passing time is never double counted and zero passing is allowed', () => {
    const { t } = simpleDay(5);
    expect(starts(t, 5)).toEqual(['08:00', '08:55', '09:50', '10:45']);
    expect(starts(t, 0)).toEqual(['08:00', '08:50', '09:40', '10:30']);
  });
});

describe('acceptance: hard anchors', () => {
  it('hard dismissal 14:00 + 15 min overflow -> exact warning, anchor stays, no compression', () => {
    const t = tpl('t', 'T', 'g', hm(12, 0), [
      blk('a', 'A', 'class', 60),
      blk('b', 'B', 'class', 75), // ends 14:15
      blk('dis', 'Dismissal', 'dismissal', 0, { lockAt: hm(14, 0) }),
    ], { dayEnd: hm(14, 0) });
    const { slots, issues } = layoutBlocks(t, 0);
    expect(slots[2].start).toBe(hm(14, 0));
    expect(slots[1].end - slots[1].start).toBe(75);
    const e = issues.find((i) => i.rule === 'anchor-overflow');
    expect(e?.severity).toBe('error');
    expect(e?.message).toContain('15 min');
  });
  it('day end overflow without a dismissal block is reported exactly', () => {
    const t = tpl('t', 'T', 'g', hm(13, 0), [blk('a', 'A', 'class', 75)], { dayEnd: hm(14, 0) });
    const e = layoutBlocks(t, 0).issues.find((i) => i.rule === 'day-end-overflow');
    expect(e?.message).toContain('15 min');
  });
  it('intermediate anchor: underfill gap and conflict', () => {
    const base = tpl('t', 'T', 'g', hm(8, 0), [
      blk('a', 'A', 'class', 50),
      blk('lunch', 'Lunch', 'lunch', 30, { lockAt: hm(9, 0) }),
      blk('c', 'C', 'class', 50),
    ]);
    const r1 = layoutBlocks(base, 0);
    expect(r1.issues.find((i) => i.rule === 'anchor-gap')?.message).toContain('10 min');
    expect(r1.slots[2].start).toBe(hm(9, 30));
    const r2 = layoutBlocks(resizeBlock(base, 'a', 70), 0);
    expect(r2.slots[1].start).toBe(hm(9, 0)); // anchor fixed
    expect(r2.issues.find((i) => i.rule === 'anchor-overflow')?.message).toContain('10 min');
  });
  it('lockBlock pins the current computed start', () => {
    const { t } = simpleDay(0);
    const t2 = lockBlock(t, 'c', 0);
    const t3 = resizeBlock(t2, 'a', 40);
    expect(layoutBlocks(t3, 0).slots[2].start).toBe(hm(9, 40));
  });
});

describe('acceptance: nested lunch and net instruction', () => {
  it('90-min class with 30-min lunch 11:15-11:45 -> outer period intact, two segments, 60 min', () => {
    const model = baseModel('m', 'x');
    model.groups = [{ id: 'g', name: 'G' }];
    const t = tpl('t', 'T', 'g', hm(10, 45), [
      blk('p', 'Period 4', 'class', 90, { children: [{ id: 'l', label: 'Lunch', kind: 'lunch', offset: 30, duration: 30 }] }),
    ]);
    const d = resolveTemplate(model, t, {});
    const b = d.blocks[0];
    expect([b.start, b.end]).toEqual([hm(10, 45), hm(12, 15)]);
    expect(b.netMinutes).toBe(60);
    expect(b.segmentsByAudience['']).toEqual([[hm(10, 45), hm(11, 15)], [hm(11, 45), hm(12, 15)]]);
  });
  it('staggered audiences each get their own net instruction', () => {
    const r = netInstruction('class', 0, 90, [
      { id: 'a', label: '1st', kind: 'lunch', start: 0, end: 30, audience: '1st' },
      { id: 'b', label: '2nd', kind: 'lunch', start: 30, end: 60, audience: '2nd' },
    ], { defaultPassing: 0, defaultLunchMinutes: 30, cafeteriaWindows: [], instructionalKinds: [] });
    expect(r.byAudience).toEqual({ '1st': 60, '2nd': 60 });
    expect(r.segments['1st']).toEqual([[30, 90]]);
    expect(r.segments['2nd']).toEqual([[0, 30], [60, 90]]);
  });
  it('overlapping nested events for the same audience are flagged', () => {
    const model = baseModel('m', 'x');
    model.groups = [{ id: 'g', name: 'G' }];
    const t = tpl('t', 'T', 'g', 0, [
      blk('p', 'P', 'class', 90, { children: [
        { id: 'a', label: 'Lunch', kind: 'lunch', offset: 0, duration: 30 },
        { id: 'b', label: 'Assembly', kind: 'meeting', offset: 20, duration: 30 },
        { id: 'c', label: 'Late', kind: 'meeting', offset: 80, duration: 30 },
      ] }),
    ]);
    const d = resolveTemplate(model, t, {});
    expect(d.issues.some((i) => i.rule === 'nested-overlap')).toBe(true);
    expect(d.issues.some((i) => i.rule === 'nested-outside-parent')).toBe(true);
    expect(d.blocks[0].netMinutes).toBe(90 - 50 - 10);
  });
});

describe('acceptance: proportional geometry', () => {
  it('a 75-min block is 1.5x a 50-min block; short passing preserved', () => {
    const t = tpl('t', 'T', 'g', 0, [blk('a', 'A', 'class', 50), blk('b', 'B', 'class', 75, { passing: 2 })]);
    const s = layoutBlocks(t, 0).slots;
    const scale = 1.7; // px per minute, any scale
    const h = (i: number) => (s[i].end - s[i].start) * scale;
    expect(h(1) / h(0)).toBe(1.5);
    expect((s[1].start - s[0].end) * scale).toBeCloseTo(2 * scale);
  });
});

describe('acceptance: cycles', () => {
  const model = baseModel('m', 'x');
  model.groups = [{ id: 'g', name: 'G' }];
  model.classes = ['A', 'B', 'C', 'D', 'E', 'F', 'X'].map((n, i) => cls(n, n, n, 'class', i));
  model.cycles = [counterCycle('c6', 'Six', 6, '2026-12-07')]; // Monday
  model.templates = [tpl('t', 'T', 'g', hm(8, 0), [
    blk('fixed', 'Daily', 'class', 50, { content: fixed('X') }),
    blk('rot', 'Rotating', 'class', 50, { content: rot('c6', ['A', 'B', 'C', 'D', 'E', 'F']) }),
    blk('custom', 'Custom', 'class', 50, { content: rot('c6', ['F', null, 'A', 'A', null, 'C']) }),
  ])];

  it('six-day cycle wraps across weekends', () => {
    const c = model.cycles[0];
    const days = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-14', '2026-12-15'];
    expect(days.map((d) => cycleDayOn(c, [], d).day)).toEqual([1, 2, 3, 4, 5, 6, 1]);
    expect(cycleDayOn(c, [], '2026-12-12').day).toBeNull(); // Saturday
  });
  it('fixed daily class and rotating class coexist; arbitrary sequences with dropped days', () => {
    const d1 = resolveDate(model, 'g', '2026-12-07')!;
    const d2 = resolveDate(model, 'g', '2026-12-08')!;
    expect(d1.blocks.map((b) => b.classId)).toEqual(['X', 'A', 'F']);
    expect(d2.blocks.map((b) => b.classId)).toEqual(['X', 'B', null]);
  });
  it('snow-day pause vs advance yield distinct next-day rotation', () => {
    const c = model.cycles[0];
    const snow = [{ date: '2026-12-09', kind: 'snow' as const, note: '' }];
    const pause = { ...c, rules: { ...c.rules, snow: 'pause' as const } };
    const adv = { ...c, rules: { ...c.rules, snow: 'advance' as const } };
    expect(cycleDayOn(pause, snow, '2026-12-09').day).toBeNull();
    expect(cycleDayOn(adv, snow, '2026-12-09').day).toBeNull();
    expect(cycleDayOn(pause, snow, '2026-12-10').day).toBe(3);
    expect(cycleDayOn(adv, snow, '2026-12-10').day).toBe(4);
  });
  it('independent lunch cycle can use a different cancellation rule', () => {
    const acad = counterCycle('a', 'A', 6, '2026-12-07');
    const lunch = counterCycle('l', 'L', 2, '2026-12-07', { rules: { weekend: 'pause', holiday: 'pause', snow: 'advance', special: 'advance' } });
    const cal = [{ date: '2026-12-08', kind: 'snow' as const, note: '' }];
    expect(cycleDayOn(acad, cal, '2026-12-09').day).toBe(2);
    expect(cycleDayOn(lunch, cal, '2026-12-09').day).toBe(1); // 1 (Mon), snow consumed 2, Wed -> 1
  });
  it('explicit reset overrides the count', () => {
    const c = model.cycles[0];
    const cal = [{ date: '2026-12-09', kind: 'instructional' as const, note: 'reset', cycleReset: { c6: 1 } }];
    expect(cycleDayOn(c, cal, '2026-12-09').day).toBe(1);
    expect(cycleDayOn(c, cal, '2026-12-10').day).toBe(2);
  });
  it('dates before the anchor count backwards', () => {
    const c = model.cycles[0];
    expect(cycleDayOn(c, [], '2026-12-04').day).toBe(6); // previous Friday
  });
  it('arbitrary positive cycle length', () => {
    const c = counterCycle('c', 'C', 11, '2026-12-07');
    expect(cycleDayOn(c, [], addDays('2026-12-07', 14 + 1)).day).toBe(12 % 11); // 11 school days later -> day 1
  });
});

describe('acceptance: cafeteria and availability', () => {
  it('four grades rotate lunches without conflict; overlap beyond capacity and out-of-window warn', () => {
    const m = demoFourGrades();
    const { issues } = resolveAllGroups(m, '2026-12-07');
    expect(issues.filter((i) => i.rule === 'cafeteria-capacity')).toHaveLength(0);
    // lunch order rotates
    const lunchStart = (d: string) => resolveAllGroups(m, d).days.map((x) => x.blocks[4].children[0].start);
    expect(lunchStart('2026-12-07')).not.toEqual(lunchStart('2026-12-08'));
    // break it: grade 6 lunch at same offset as grade 5
    const broken: Model = JSON.parse(JSON.stringify(m));
    const kid = broken.templates[1].blocks[4].children[0];
    kid.offsetRotation = { cycleId: 'lunch', offsets: [0, 30, 60, 90] };
    const b = resolveAllGroups(broken, '2026-12-07').issues;
    expect(b.some((i) => i.rule === 'cafeteria-capacity')).toBe(true);
    broken.settings.cafeteriaWindows = [{ id: 'w', start: hm(11, 7), end: hm(12, 0), label: 'Short' }];
    expect(resolveAllGroups(broken, '2026-12-07').issues.some((i) => i.rule === 'lunch-outside-window')).toBe(true);
  });
  it('teacher unavailable during class -> warning', () => {
    const m = baseModel('m', 'x');
    m.groups = [{ id: 'g', name: 'G' }];
    m.teachers = [{ id: 't', name: 'T', unavailable: [{ id: 'u', start: hm(9, 0), end: hm(9, 30), label: 'Duty' }] }];
    m.classes = [cls('math', 'Math', 'M', 'class', 0, { teacherId: 't' })];
    m.templates = [tpl('t', 'T', 'g', hm(8, 30), [blk('a', 'A', 'class', 50, { content: fixed('math') })])];
    const d = resolveDate(m, 'g', '2026-12-07')!;
    const w = teacherIssues(m, d);
    expect(w).toHaveLength(1);
    expect(w[0].message).toContain('20 min overlap');
  });
  it('no cafeteria issues on an empty day', () => {
    expect(cafeteriaIssues(baseModel('m', 'x'), [])).toEqual([]);
  });
});

describe('acceptance: date overrides and personal plans', () => {
  it('one-date assembly override does not change tomorrow or the master; reset restores', () => {
    const { model, t } = simpleDay(0);
    const master = JSON.stringify(model.templates);
    const ovT: DayTemplate = JSON.parse(JSON.stringify(t));
    ovT.blocks = insertBlock(ovT, newBlock('Assembly', 'meeting', 45), 2).blocks;
    const withOv: Model = { ...model, overrides: [{ id: 'o', date: '2026-12-07', groupId: 'g', note: 'Assembly', template: ovT }] };
    expect(resolveDate(withOv, 'g', '2026-12-07')!.blocks).toHaveLength(5);
    expect(resolveDate(withOv, 'g', '2026-12-07')!.isOverride).toBe(true);
    expect(resolveDate(withOv, 'g', '2026-12-08')!.blocks).toHaveLength(4);
    expect(JSON.stringify(withOv.templates)).toBe(master);
    const reverted: Model = { ...withOv, overrides: [] };
    expect(resolveDate(reverted, 'g', '2026-12-07')!.blocks).toHaveLength(4);
  });
});

describe('edits', () => {
  it('move, split, duplicate, remove keep data consistent', () => {
    const { t } = simpleDay(0);
    expect(moveBlock(t, 'd', 0).blocks.map((b) => b.id)).toEqual(['d', 'a', 'b', 'c']);
    const s = splitBlock(t, 'a', 20);
    expect(s.blocks.length).toBe(5);
    expect(durs(s, 0).slice(0, 2)).toEqual([20, 30]);
    expect(layoutBlocks(s, 0).slots[2].start).toBe(layoutBlocks(t, 0).slots[1].start);
    const dup = duplicateBlock(t, 'b');
    expect(dup.blocks[2].id).not.toBe('b');
    expect(removeBlock(t, 'a').blocks).toHaveLength(3);
  });
});

describe('validation and persistence', () => {
  it('detects duplicate ids and impossible constraints', () => {
    const m = baseModel('m', 'x');
    m.groups = [{ id: 'g', name: 'G' }];
    m.classes = [cls('x', 'X', 'X', 'class', 0, { minMinutes: 300, maxMinutes: 200 }), cls('x', 'Y', 'Y', 'class', 1)];
    const issues = modelIssues(m);
    expect(issues.some((i) => i.rule === 'duplicate-id')).toBe(true);
    expect(issues.some((i) => i.rule === 'impossible-constraint')).toBe(true);
  });
  it('import rejects junk and accepts its own export', () => {
    expect(parseImport('not json').errors.length).toBeGreaterThan(0);
    expect(parseImport('{"a":1}').errors.length).toBeGreaterThan(0);
    const m = demoFourGrades();
    m.classes[0].appearance = { ...m.classes[0].appearance, pattern: 'checker', icon: 'star', primary: '#123456' };
    const back = parseImport(exportModel(m));
    expect(back.errors).toEqual([]);
    expect(back.model!.classes[0].appearance).toEqual(m.classes[0].appearance);
    expect(JSON.stringify(back.model)).toBe(JSON.stringify(m));
  });
  it('duplicated models are independent', () => {
    const m = demoFourGrades();
    const c = duplicateModel(m);
    c.templates[0].blocks[1].duration = 99;
    expect(m.templates[0].blocks[1].duration).toBe(55);
    expect(c.id).not.toBe(m.id);
  });
  it('empty schedule resolves without crashing', () => {
    const m = baseModel('m', 'x');
    m.groups = [{ id: 'g', name: 'G' }];
    m.templates = [tpl('t', 'T', 'g', hm(8, 0), [])];
    expect(resolveDate(m, 'g', '2026-12-07')!.blocks).toEqual([]);
    expect(classTotals(m, 'g', 'week', '2026-12-07').rows).toEqual([]);
  });
});

describe('class identity', () => {
  it('identity belongs to the class id, so it follows the class to any slot', () => {
    const m = baseModel('m', 'x');
    m.groups = [{ id: 'g', name: 'G' }];
    m.classes = [cls('sci', 'Science', 'SCI', 'class', 3)];
    m.cycles = [counterCycle('c', 'C', 2, '2026-12-07')];
    m.templates = [tpl('t', 'T', 'g', 0, [
      blk('s1', 'S1', 'class', 50, { content: rot('c', ['sci', null]) }),
      blk('s2', 'S2', 'class', 50, { content: rot('c', [null, 'sci']) }),
    ])];
    const d1 = resolveDate(m, 'g', '2026-12-07')!;
    const d2 = resolveDate(m, 'g', '2026-12-08')!;
    expect(d1.blocks[0].classId).toBe('sci');
    expect(d2.blocks[1].classId).toBe('sci');
  });
  it('patterns render to CSS and labels pick readable text', () => {
    const a = { primary: '#a8c4f0', secondary: '#2f5aa3', pattern: 'stripes' as const, icon: 'none' as const, placement: 'full' as const, intensity: 0.4, colorOnly: false };
    expect(patternCSS(a)).toContain('repeating-linear-gradient');
    expect(patternCSS({ ...a, colorOnly: true })).toBe('#a8c4f0');
    expect(readableText('#ffffff')).toBe('#141414');
    expect(readableText('#1a1a1a')).toBe('#ffffff');
  });
});

describe('overlays (breakfast, lunch waves, recess…)', () => {
  const base = () => {
    const m = baseModel('m', 'x');
    m.groups = [{ id: 'g1', name: 'G1' }, { id: 'g2', name: 'G2' }];
    m.classes = [cls('math', 'Math', 'M', 'class', 0)];
    m.templates = m.groups.map((g) => tpl(`t_${g.id}`, 'T', g.id, hm(8, 0), [
      blk(`${g.id}_hr`, 'Homeroom', 'homeroom', 15),
      blk(`${g.id}_p1`, 'P1', 'class', 60, { content: fixed('math') }),
    ]));
    return m;
  };
  it('a non-instructional overlay is drawn but leaves times and instruction unchanged', () => {
    const m = base();
    m.overlays = [{ id: 'b', label: 'Breakfast', kind: 'breakfast', start: hm(8, 0), end: hm(8, 25), color: '#f2b84b', reducesInstruction: false, visible: true }];
    const d = resolveDate(m, 'g1', '2026-12-07')!;
    expect(d.overlays.map((o) => o.label)).toEqual(['Breakfast']);
    expect(d.blocks[1].start).toBe(hm(8, 15));
    expect(d.blocks[1].netMinutes).toBe(60);
  });
  it('an overlay that takes instruction time subtracts only the overlapping minutes', () => {
    const m = base();
    m.overlays = [{ id: 'r', label: 'Recess', kind: 'recess', start: hm(9, 0), end: hm(9, 30), color: '#7cc47f', reducesInstruction: true, visible: true }];
    const d = resolveDate(m, 'g1', '2026-12-07')!;
    expect(d.blocks[1].end).toBe(hm(9, 15)); // block not moved or split
    expect(d.blocks[1].netMinutes).toBe(45); // 9:00–9:15 overlaps
    expect(d.blocks[1].segmentsByAudience['']).toEqual([[hm(8, 15), hm(9, 0)]]);
  });
  it('applies only to selected groups and weekdays', () => {
    const m = base();
    m.overlays = [{ id: 'r', label: 'Recess', kind: 'recess', start: hm(8, 30), end: hm(8, 45), groupIds: ['g2'], weekdays: [3], color: '#7cc47f', reducesInstruction: true, visible: true }];
    expect(resolveDate(m, 'g1', '2026-12-09')!.overlays).toEqual([]);
    expect(resolveDate(m, 'g2', '2026-12-08')!.overlays).toEqual([]); // Tuesday
    const wed = resolveDate(m, 'g2', '2026-12-09')!;
    expect(wed.overlays).toHaveLength(1);
    expect(wed.blocks[1].netMinutes).toBe(45);
  });
  it('lunch overlays count in cafeteria capacity checks', () => {
    const m = base();
    m.settings.cafeteriaCapacity = 1;
    m.overlays = [{ id: 'l', label: 'Lunch wave', kind: 'lunch', start: hm(11, 0), end: hm(11, 30), color: '#e08a6d', reducesInstruction: true, visible: true }];
    const { issues } = resolveAllGroups(m, '2026-12-07');
    expect(issues.some((i) => i.rule === 'cafeteria-capacity')).toBe(true);
  });
  it('old models without overlays import cleanly', () => {
    const m = base() as Partial<Model>;
    delete m.overlays;
    const r = parseImport(JSON.stringify(m));
    expect(r.errors).toEqual([]);
    expect(r.model!.overlays).toEqual([]);
  });
});

describe('typed and keyboard time edits', () => {
  it('typing a new end time changes duration and shifts later blocks', () => {
    const { t } = simpleDay(0);
    const r = setBlockTimes(t, 'b', hm(8, 50), hm(9, 50), 0);
    expect(r.error).toBeUndefined();
    expect(starts(r.template, 0)).toEqual(['08:00', '08:50', '09:50', '10:40']);
  });
  it('typing a later start adds passing time before the block; earlier than previous end is refused', () => {
    const { t } = simpleDay(0);
    const later = setBlockTimes(t, 'c', hm(9, 45), hm(10, 35), 0);
    expect(later.template.blocks[2].passingBefore).toBe(5);
    expect(starts(later.template, 0)).toEqual(['08:00', '08:50', '09:45', '10:35']);
    const bad = setBlockTimes(t, 'c', hm(9, 30), hm(10, 20), 0);
    expect(bad.error).toContain("can't start before");
    expect(bad.template).toBe(t); // nothing silently compressed
  });
  it('first block moves the day start; locked block moves its anchor', () => {
    const { t } = simpleDay(0);
    expect(setBlockTimes(t, 'a', hm(8, 30), hm(9, 20), 0).template.dayStart).toBe(hm(8, 30));
    const locked = lockBlock(t, 'c', 0);
    const r = setBlockTimes(locked, 'c', hm(9, 30), hm(10, 0), 0);
    expect(r.template.blocks[2].anchorStart).toBe(hm(9, 30));
    expect(r.template.blocks[2].duration).toBe(30);
  });
  it('nudge keeps length and respects the previous block', () => {
    const { t } = simpleDay(0);
    const r = nudgeBlock(t, 'c', 5, 0);
    expect(durs(r.template, 0)).toEqual([50, 50, 50, 50]);
    expect(starts(r.template, 0)[2]).toBe('09:45');
    expect(nudgeBlock(t, 'c', -5, 0).error).toBeDefined();
  });
});

describe('cycle-wide class swap (drag a class in the Full-cycle view)', () => {
  const build = () => {
    const m = baseModel('sw', 'swap');
    m.groups = [{ id: 'g', name: 'G' }, { id: 'h', name: 'Other group' }];
    m.classes = ['P1', 'P2', 'P3', 'P4', 'X'].map((id, i) => cls(id, id === 'X' ? 'Lab' : `Period ${i + 1}`, id, 'class', i));
    m.cycles = [counterCycle('c4', 'Four-day', 4, '2026-12-07'), counterCycle('c2', 'Two-day', 2, '2026-12-07')];
    const P = ['P1', 'P2', 'P3', 'P4'];
    const slot = (k: number) => rot('c4', Array.from({ length: 4 }, (_, d) => ({ classId: P[(d + k) % 4], ...(k === 0 && d === 2 ? { note: 'Team meeting' } : {}) })));
    m.templates = [
      tpl('t1', 'Day A', 'g', hm(8, 0), [blk('s1', 'Slot 1', 'class', 50, { content: slot(0) }), blk('s2', 'Slot 2', 'class', 50, { content: slot(1) }),
        blk('lab', 'Lab', 'class', 30, { content: fixed('P1') }), blk('s3', 'Slot 3', 'class', 50, { content: slot(2) }), blk('s4', 'Slot 4', 'class', 50, { content: slot(3) }),
        blk('o', 'Other cycle', 'class', 30, { content: rot('c2', ['P1', 'P2']) })]),
      tpl('t2', 'Day B (same group)', 'g', hm(8, 0), [blk('b1', 'Slot 1', 'class', 50, { content: slot(0) })]),
      tpl('t3', 'Other group', 'h', hm(8, 0), [blk('h1', 'Slot 1', 'class', 50, { content: slot(0) })]),
    ];
    return m;
  };
  const day = (m: Model, d: number) => resolveTemplate(m, m.templates[0], { c4: d, c2: 1 }).blocks.filter((b) => b.id.startsWith('s')).map((b) => b.classId).join(' ');

  it('swapping P2 into Slot 1 on Day 1 readjusts every day of the cycle', () => {
    const { model, changed } = swapClassesInCycle(build(), 'g', 'c4', 'P1', 'P2');
    expect(changed).toBe(10); // 2 classes x 4 slots in t1 + 2 in t2 (slot 1 shows each once in 4 days)
    expect([1, 2, 3, 4].map((d) => day(model, d))).toEqual(['P2 P1 P3 P4', 'P1 P3 P4 P2', 'P3 P4 P2 P1', 'P4 P2 P1 P3']);
  });
  it('leaves fixed blocks, other cycles, other groups and notes alone', () => {
    const before = build();
    const { model } = swapClassesInCycle(before, 'g', 'c4', 'P1', 'P2');
    const t1 = model.templates[0];
    expect(t1.blocks.find((b) => b.id === 'lab')!.content).toEqual({ mode: 'fixed', classId: 'P1' });
    expect(t1.blocks.find((b) => b.id === 'o')!.content).toEqual(before.templates[0].blocks.find((b) => b.id === 'o')!.content);
    expect(model.templates[2]).toBe(before.templates[2]);
    const s1 = t1.blocks[0].content;
    expect(s1.mode === 'rotation' && s1.sequence[2]).toEqual({ classId: 'P3', note: 'Team meeting' });
  });
  it('also updates the group\'s other templates on the same cycle', () => {
    const { model } = swapClassesInCycle(build(), 'g', 'c4', 'P1', 'P2');
    const b1 = model.templates[1].blocks[0].content;
    expect(b1.mode === 'rotation' && b1.sequence.map((e) => e.classId)).toEqual(['P2', 'P1', 'P3', 'P4']);
  });
  it('swapping a class with itself changes nothing; swapping twice restores the original', () => {
    const m = build();
    expect(swapClassesInCycle(m, 'g', 'c4', 'P1', 'P1')).toEqual({ model: m, changed: 0 });
    const twice = swapClassesInCycle(swapClassesInCycle(m, 'g', 'c4', 'P1', 'P2').model, 'g', 'c4', 'P1', 'P2').model;
    expect(twice.templates).toEqual(m.templates);
  });
  it('renaming to the new order swaps names and short labels; colors stay with each class', () => {
    const m = swapClassNames(build(), 'P1', 'P2');
    const p1 = m.classes.find((c) => c.id === 'P1')!, p2 = m.classes.find((c) => c.id === 'P2')!;
    expect([p1.name, p1.short, p2.name, p2.short]).toEqual(['Period 2', 'P2', 'Period 1', 'P1']);
    expect(p1.appearance).toEqual(build().classes[0].appearance);
  });
});
