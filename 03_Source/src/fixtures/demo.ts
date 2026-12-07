import type { Model, TemplateBlock } from '../engine/types';
import { hm } from '../engine/time';
import { autoAppearance } from '../engine/appearance';
import { baseModel, blk, cls, counterCycle, fixed, rot, tpl } from './helpers';
import { uid } from '../engine/edit';

/** Fictional four-grade middle/elementary demo: shared cafeteria, independent lunch cycle, teacher availability. */
export function demoFourGrades(): Model {
  const m = baseModel('demo_4g', 'Demo — Four grades, shared cafeteria', {
    description: 'Fictional demo: grades 5–8 share one bell schedule, a six-day academic rotation and an independent four-day lunch cycle through one cafeteria.',
  });
  m.settings.defaultPassing = 3;
  m.settings.cafeteriaWindows = [{ id: 'cw1', start: hm(11, 7), end: hm(13, 7), label: 'Cafeteria' }];
  m.settings.cafeteriaCapacity = 1;
  m.groups = [5, 6, 7, 8].map((g) => ({ id: `g${g}`, name: `Grade ${g}` }));
  m.teachers = [
    { id: 'tSci', name: 'Ms. Rivera (fictional)', unavailable: [{ id: 'u1', start: hm(13, 10), end: hm(14, 5), weekdays: [3], label: 'District PD' }] },
    { id: 'tMath', name: 'Mr. Okafor (fictional)', unavailable: [] },
  ];
  const subjects = ['ELA', 'Math', 'Science', 'Social Studies', 'PE / Health', 'Arts'];
  m.classes = subjects.map((s, i) =>
    cls(`s${i}`, s, s.slice(0, 3).toUpperCase(), i >= 4 ? 'special' : 'class', 0, {
      appearance: autoAppearance(i),
      measure: 'cycle',
      ...(s === 'Math' ? { teacherId: 'tMath', minMinutes: 330 } : {}),
      ...(s === 'Science' ? { teacherId: 'tSci' } : {}),
      ...(s === 'ELA' ? { minMinutes: 400 } : {}),
    }),
  );
  m.classes.push(cls('hr', 'Homeroom', 'HR', 'homeroom', '#dcdcdc'));
  m.cycles = [
    counterCycle('acad', 'Academic 6-day', 6, '2026-12-07'),
    counterCycle('lunch', 'Lunch order 4-day', 4, '2026-12-07', {
      rules: { weekend: 'pause', holiday: 'pause', snow: 'advance', special: 'advance' },
    }),
  ];
  m.calendar = [
    { date: '2026-12-10', kind: 'snow', note: 'Snow day (example)' },
    { date: '2026-12-18', kind: 'special', note: 'Winter assembly' },
    { date: '2026-12-21', kind: 'holiday', note: 'Winter break' },
    { date: '2026-12-22', kind: 'holiday', note: 'Winter break' },
  ];
  m.overlays = [
    {
      id: 'ov_breakfast', label: 'Breakfast in the classroom', kind: 'breakfast', start: hm(8, 0), end: hm(8, 20),
      color: '#f2b84b', reducesInstruction: false, visible: true, note: 'Grab-and-go; overlaps homeroom and the start of Period 1',
    },
    {
      id: 'ov_recess', label: 'Recess', kind: 'recess', start: hm(13, 10), end: hm(13, 25), groupIds: ['g5'],
      color: '#7cc47f', reducesInstruction: true, visible: true, note: 'Grade 5 only; takes 15 min from Period 5',
    },
  ];
  const ids = subjects.map((_, i) => `s${i}`);
  m.templates = m.groups.map((g, gi) => {
    const seq = (slot: number) => Array.from({ length: 6 }, (_, d) => ids[(slot + d + gi) % 6]);
    const blocks: TemplateBlock[] = [
      blk(`${g.id}_hr`, 'Homeroom', 'homeroom', 10, { content: fixed('hr') }),
      blk(`${g.id}_p1`, 'Period 1', 'class', 55, { content: rot('acad', seq(0)) }),
      blk(`${g.id}_p2`, 'Period 2', 'class', 55, { content: rot('acad', seq(1)) }),
      blk(`${g.id}_p3`, 'Period 3', 'class', 55, { content: rot('acad', seq(2)) }),
      blk(`${g.id}_p4`, 'Period 4 + lunch', 'class', 120, {
        content: rot('acad', seq(3)),
        children: [{
          id: `${g.id}_lunch`, label: 'Lunch', kind: 'lunch', offset: gi * 30, duration: 30,
          offsetRotation: { cycleId: 'lunch', offsets: [0, 1, 2, 3].map((d) => ((gi + d) % 4) * 30) },
        }],
      }),
      blk(`${g.id}_p5`, 'Period 5', 'class', 55, { content: rot('acad', seq(4)) }),
      blk(`${g.id}_p6`, 'Period 6', 'class', 55, { content: rot('acad', seq(5)) }),
      blk(`${g.id}_dis`, 'Dismissal', 'dismissal', 0, { lockAt: hm(15, 3), passing: 0 }),
    ];
    return tpl(`t_${g.id}`, 'Regular day', g.id, hm(8, 0), blocks, { dayEnd: hm(15, 3) });
  });
  return m;
}

export interface WizardInput {
  name: string;
  dayStart: number;
  dayEnd: number;
  groups: string[];
  subjects: string[];
  periods: number;
  periodMinutes: number;
  passing: number;
  cycleLength: number;
  anchorDate: string;
  lunchAfterPeriod: number; // 0 = no lunch
  lunchMinutes: number;
}

/** Build a starter model from the setup wizard. Produces a valid, editable day. */
export function modelFromWizard(w: WizardInput): Model {
  const id = uid('mdl');
  const now = new Date().toISOString();
  const m = baseModel(id, w.name || 'New schedule', { createdAt: now, updatedAt: now });
  m.settings.defaultPassing = Math.max(0, w.passing);
  m.settings.defaultLunchMinutes = w.lunchMinutes;
  m.groups = (w.groups.length ? w.groups : ['School']).map((n, i) => ({ id: `g${i + 1}`, name: n }));
  const subjects = w.subjects.length ? w.subjects : Array.from({ length: w.periods }, (_, i) => `Class ${i + 1}`);
  m.classes = subjects.map((s, i) => cls(`c${i + 1}`, s, s.slice(0, 3).toUpperCase(), 'class', i));
  const useCycle = w.cycleLength > 1;
  if (useCycle) m.cycles = [counterCycle('cy1', `${w.cycleLength}-day rotation`, w.cycleLength, w.anchorDate)];
  const ids = m.classes.map((c) => c.id);
  m.templates = m.groups.map((g) => {
    const blocks: TemplateBlock[] = [];
    for (let p = 0; p < w.periods; p++) {
      const content = useCycle
        ? rot('cy1', Array.from({ length: w.cycleLength }, (_, d) => ids[(p + d) % ids.length]))
        : ids[p % ids.length] ? fixed(ids[p % ids.length]) : { mode: 'none' as const };
      blocks.push(blk(uid('blk'), `Period ${p + 1}`, 'class', w.periodMinutes, { content }));
      if (w.lunchAfterPeriod === p + 1) blocks.push(blk(uid('blk'), 'Lunch', 'lunch', w.lunchMinutes));
    }
    blocks.push(blk(uid('blk'), 'Dismissal', 'dismissal', 0, { lockAt: w.dayEnd, passing: 0 }));
    return tpl(uid('tpl'), 'Regular day', g.id, w.dayStart, blocks, { dayEnd: w.dayEnd });
  });
  return m;
}
