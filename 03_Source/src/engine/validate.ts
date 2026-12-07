import type { Model, ResolvedDay, ValidationIssue } from './types';
import { fmt12, overlap, weekday } from './time';

/** Teacher-unavailable-during-class warnings for one resolved day. */
export function teacherIssues(model: Model, day: ResolvedDay): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  const wd = day.date ? weekday(day.date) : undefined;
  for (const b of day.blocks) {
    const ids = [b.classId, ...b.children.map((c) => c.classId)].filter(Boolean) as string[];
    for (const cid of ids) {
      const cls = model.classes.find((c) => c.id === cid);
      if (!cls?.teacherId) continue;
      const teacher = model.teachers.find((t) => t.id === cls.teacherId);
      if (!teacher) continue;
      for (const w of teacher.unavailable) {
        if (w.weekdays?.length && wd != null && !w.weekdays.includes(wd)) continue;
        const ov = overlap(b.start, b.end, w.start, w.end);
        if (ov > 0) {
          out.push({
            severity: 'warning', rule: 'teacher-unavailable',
            message: `${teacher.name} is unavailable (${w.label || 'unavailable'} ${fmt12(w.start)}–${fmt12(w.end)}) during ${cls.name} (${fmt12(b.start)}–${fmt12(b.end)}): ${ov} min overlap.`,
            date: day.date, groupId: day.groupId, blockId: b.id,
            actual: `${fmt12(b.start)}–${fmt12(b.end)}`, expected: `outside ${fmt12(w.start)}–${fmt12(w.end)}`,
            fixes: ['Move the class to another slot', 'Assign another teacher', 'Edit the availability window'],
          });
        }
      }
    }
  }
  return out;
}

export interface LunchUse {
  groupId: string;
  label: string;
  start: number;
  end: number;
  blockId: string;
}

export function lunchUses(day: ResolvedDay): LunchUse[] {
  const out: LunchUse[] = [];
  for (const b of day.blocks) {
    if (b.kind === 'lunch' && b.end > b.start) out.push({ groupId: day.groupId, label: b.label, start: b.start, end: b.end, blockId: b.id });
    for (const c of b.children) {
      if (c.kind === 'lunch' && c.end > c.start)
        out.push({ groupId: day.groupId, label: c.audience ? `${c.label} (${c.audience})` : c.label, start: c.start, end: c.end, blockId: b.id });
    }
  }
  for (const o of day.overlays ?? []) {
    if (o.kind === 'lunch') out.push({ groupId: day.groupId, label: `${o.label} (overlay)`, start: o.start, end: o.end, blockId: o.id });
  }
  return out;
}

/** Cafeteria checks across all groups on a date: out-of-window lunches and over-capacity overlaps. */
export function cafeteriaIssues(model: Model, days: ResolvedDay[], date?: string): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  const uses = days.flatMap(lunchUses);
  const wins = model.settings.cafeteriaWindows;
  if (wins.length) {
    for (const u of uses) {
      const covered = wins.reduce((s, w) => s + overlap(u.start, u.end, w.start, w.end), 0);
      if (covered < u.end - u.start) {
        const g = model.groups.find((x) => x.id === u.groupId)?.name ?? u.groupId;
        out.push({
          severity: 'warning', rule: 'lunch-outside-window',
          message: `${g}: ${u.label} ${fmt12(u.start)}–${fmt12(u.end)} is ${u.end - u.start - covered} min outside cafeteria windows.`,
          date, groupId: u.groupId, blockId: u.blockId,
          actual: `${fmt12(u.start)}–${fmt12(u.end)}`,
          expected: wins.map((w) => `${fmt12(w.start)}–${fmt12(w.end)}`).join(', '),
          fixes: ['Move lunch into a cafeteria window', 'Add or widen a cafeteria window'],
        });
      }
    }
  }
  const cap = model.settings.cafeteriaCapacity;
  if (cap != null && uses.length) {
    // sweep minute boundaries
    const pts = Array.from(new Set(uses.flatMap((u) => [u.start, u.end]))).sort((a, b) => a - b);
    let runStart: number | null = null;
    let runMax = 0;
    let runWho: string[] = [];
    const flush = (end: number) => {
      if (runStart != null) {
        out.push({
          severity: 'warning', rule: 'cafeteria-capacity',
          message: `${runMax} lunch groups in the cafeteria ${fmt12(runStart)}–${fmt12(end)} (capacity ${cap}): ${runWho.join(', ')}.`,
          date, actual: `${runMax} groups`, expected: `≤ ${cap}`,
          fixes: ['Stagger lunches', 'Raise capacity if the cafeteria allows shared lunches'],
        });
      }
      runStart = null; runMax = 0; runWho = [];
    };
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const active = uses.filter((u) => u.start <= a && u.end >= b);
      if (active.length > cap) {
        if (runStart == null) runStart = a;
        runMax = Math.max(runMax, active.length);
        const names = active.map((u) => `${model.groups.find((g) => g.id === u.groupId)?.name ?? u.groupId} ${u.label}`);
        runWho = Array.from(new Set([...runWho, ...names]));
      } else flush(a);
    }
    flush(pts[pts.length - 1]);
  }
  return out;
}

/** Structural validation of a model (ids, references, ranges). */
export function modelIssues(model: Model): ValidationIssue[] {
  const out: ValidationIssue[] = [];
  const seen = new Map<string, string>();
  const reg = (id: string, what: string) => {
    if (!id) out.push({ severity: 'error', rule: 'missing-id', message: `${what} has no id.` });
    else if (seen.has(id)) out.push({ severity: 'error', rule: 'duplicate-id', message: `Duplicate id "${id}" (${seen.get(id)} and ${what}).` });
    else seen.set(id, what);
  };
  model.groups.forEach((g) => reg(g.id, `group ${g.name}`));
  model.classes.forEach((c) => reg(c.id, `class ${c.name}`));
  model.cycles.forEach((c) => reg(c.id, `cycle ${c.name}`));
  model.teachers.forEach((t) => reg(t.id, `teacher ${t.name}`));
  model.templates.forEach((t) => {
    reg(t.id, `template ${t.name}`);
    t.blocks.forEach((b) => {
      reg(b.id, `block ${b.label} in ${t.name}`);
      b.children.forEach((c) => reg(c.id, `activity ${c.label} in ${b.label}`));
      if (!Number.isFinite(b.duration) || b.duration < 0)
        out.push({ severity: 'error', rule: 'invalid-duration', message: `"${b.label}" in ${t.name} has invalid duration ${b.duration}.`, blockId: b.id });
      if (b.content.mode === 'fixed' && !model.classes.some((c) => c.id === (b.content as { classId: string }).classId))
        out.push({ severity: 'warning', rule: 'missing-class', message: `"${b.label}" refers to a class that does not exist.`, blockId: b.id });
      if (b.content.mode === 'rotation' && !model.cycles.some((c) => c.id === (b.content as { cycleId: string }).cycleId))
        out.push({ severity: 'warning', rule: 'missing-cycle', message: `"${b.label}" rotates on a cycle that does not exist.`, blockId: b.id });
    });
    if (!model.groups.some((g) => g.id === t.groupId))
      out.push({ severity: 'warning', rule: 'missing-group', message: `Template "${t.name}" belongs to a missing group.` });
  });
  model.cycles.forEach((c) => {
    if (!(c.length >= 1)) out.push({ severity: 'error', rule: 'cycle-length', message: `Cycle "${c.name}" must have a positive length.` });
    if (c.anchorDay < 1 || c.anchorDay > c.length) out.push({ severity: 'error', rule: 'cycle-anchor', message: `Cycle "${c.name}" anchor day must be 1–${c.length}.` });
  });
  model.classes.forEach((c) => {
    if (c.minMinutes != null && c.maxMinutes != null && c.minMinutes > c.maxMinutes)
      out.push({ severity: 'error', rule: 'impossible-constraint', message: `${c.name}: minimum ${c.minMinutes} min exceeds maximum ${c.maxMinutes} min — no schedule can satisfy this.` });
  });
  return out;
}
