import type { Cycle, MeasurePeriod, Model, ResolvedDay, ValidationIssue } from './types';
import { allCycleDays, cycleDayOn } from './cycles';
import { pickTemplate, resolveDate, resolveTemplate } from './resolve';
import { addDays, weekStart } from './time';
import { cafeteriaIssues, teacherIssues } from './validate';

/** Everything resolved for one date across all groups, with cross-group issues. */
export function resolveAllGroups(model: Model, date: string): { days: ResolvedDay[]; issues: ValidationIssue[] } {
  const days = model.groups.map((g) => resolveDate(model, g.id, date)).filter(Boolean) as ResolvedDay[];
  const issues: ValidationIssue[] = [];
  for (const d of days) issues.push(...d.issues, ...teacherIssues(model, d));
  issues.push(...cafeteriaIssues(model, days, date));
  return { days, issues };
}

/** Sum net instructional minutes per class id in a set of resolved days. */
export function minutesByClass(days: ResolvedDay[]): Record<string, number> {
  const out: Record<string, number> = {};
  for (const d of days) {
    for (const b of d.blocks) {
      if (b.classId) out[b.classId] = (out[b.classId] ?? 0) + b.netMinutes;
      for (const c of b.children) {
        if (c.classId && c.classId !== b.classId) out[c.classId] = (out[c.classId] ?? 0) + (c.end - c.start);
      }
    }
  }
  return out;
}

/** Resolve each day of one full cycle for a group, without dates (cycle positions only). */
export function resolveCycle(model: Model, groupId: string, cycle: Cycle): ResolvedDay[] {
  const out: ResolvedDay[] = [];
  for (let d = 1; d <= cycle.length; d++) {
    const cycleDays: Record<string, number | null> = {};
    for (const c of model.cycles) cycleDays[c.id] = c.id === cycle.id ? d : 1;
    const { template } = pickTemplate(model, groupId, undefined, cycleDays);
    if (!template) continue;
    // weekday cycles map position -> template selectors keyed on weekdays
    let t = template;
    if (cycle.kind === 'weekday') {
      const wd = cycle.weekdays[d - 1];
      const byWd = model.templates.find((x) => x.groupId === groupId && x.selector.kind === 'weekdays' && x.selector.days.includes(wd));
      if (byWd) t = byWd;
    }
    out.push(resolveTemplate(model, t, cycleDays));
  }
  return out;
}

export function weekDays(model: Model, groupId: string, date: string): ResolvedDay[] {
  const mon = weekStart(date);
  const out: ResolvedDay[] = [];
  for (let i = 0; i < 7; i++) {
    const d = addDays(mon, i);
    const cd = allCycleDays(model, d);
    const anyCounted = Object.values(cd).some((v) => v != null);
    const entry = model.calendar.find((c) => c.date === d);
    if (entry && (entry.kind === 'holiday' || entry.kind === 'snow')) continue;
    if (!anyCounted && !entry && model.cycles.length) continue;
    if (!model.cycles.length && (i >= 5)) continue;
    const r = resolveDate(model, groupId, d);
    if (r) out.push(r);
  }
  return out;
}

export interface ClassTotalRow {
  classId: string;
  name: string;
  minutes: number;
  min?: number;
  max?: number;
  status: 'ok' | 'under' | 'over' | 'none';
}

export function primaryCycle(model: Model, groupId: string): Cycle | undefined {
  const used = new Set<string>();
  for (const t of model.templates.filter((x) => x.groupId === groupId)) {
    if (t.selector.kind === 'cycleDays') used.add(t.selector.cycleId);
    for (const b of t.blocks) if (b.content.mode === 'rotation') used.add(b.content.cycleId);
  }
  return model.cycles.find((c) => used.has(c.id)) ?? model.cycles[0];
}

/** Instructional totals for one group per measurement period, checked against class min/max. */
export function classTotals(model: Model, groupId: string, period: MeasurePeriod, date: string): { rows: ClassTotalRow[]; days: ResolvedDay[]; issues: ValidationIssue[] } {
  let days: ResolvedDay[] = [];
  if (period === 'day') {
    const r = resolveDate(model, groupId, date);
    days = r ? [r] : [];
  } else if (period === 'week') {
    days = weekDays(model, groupId, date);
  } else {
    const c = primaryCycle(model, groupId);
    days = c ? resolveCycle(model, groupId, c) : [];
  }
  const totals = minutesByClass(days);
  const rows: ClassTotalRow[] = [];
  const issues: ValidationIssue[] = [];
  for (const cls of model.classes) {
    const minutes = totals[cls.id] ?? 0;
    const applies = (cls.measure ?? 'week') === period;
    const min = applies ? cls.minMinutes : undefined;
    const max = applies ? cls.maxMinutes : undefined;
    let status: ClassTotalRow['status'] = min == null && max == null ? 'none' : 'ok';
    if (min != null && minutes < min) status = 'under';
    if (max != null && minutes > max) status = 'over';
    if (minutes === 0 && status === 'none') continue;
    rows.push({ classId: cls.id, name: cls.name, minutes, min, max, status });
    if (status === 'under' || status === 'over') {
      issues.push({
        severity: 'warning', rule: `instruction-${status}`,
        message: `${cls.name}: ${minutes} net instructional min per ${period}; ${status === 'under' ? `minimum ${min}` : `maximum ${max}`}.`,
        groupId, actual: `${minutes} min`, expected: status === 'under' ? `≥ ${min}` : `≤ ${max}`,
        fixes: ['Lengthen or add blocks for this class', 'Adjust the constraint'],
      });
    }
  }
  return { rows, days, issues };
}

/** Upcoming exceptions (overrides, calendar entries) */
export function exceptionsList(model: Model) {
  return [
    ...model.calendar.map((c) => ({ date: c.date, what: `${c.kind}${c.note ? `: ${c.note}` : ''}`, kind: 'calendar' as const })),
    ...model.overrides.map((o) => ({ date: o.date, what: `override (${model.groups.find((g) => g.id === o.groupId)?.name ?? o.groupId})${o.note ? `: ${o.note}` : ''}`, kind: 'override' as const })),
  ].sort((a, b) => (a.date < b.date ? -1 : 1));
}

export function cycleSummary(model: Model, date: string) {
  return model.cycles.map((c) => ({ cycle: c, ...cycleDayOn(c, model.calendar, date) }));
}

// ---------- CSV ----------
function csvCell(s: string | number): string {
  const v = String(s);
  return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
}

export function dayToCSV(model: Model, days: ResolvedDay[]): string {
  const rows: (string | number)[][] = [['date', 'group', 'template', 'block', 'class', 'kind', 'start', 'end', 'minutes', 'net_instruction', 'embedded']];
  const t = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  for (const d of days) {
    const g = model.groups.find((x) => x.id === d.groupId)?.name ?? d.groupId;
    for (const b of d.blocks) {
      const cls = model.classes.find((c) => c.id === b.classId);
      rows.push([
        d.date ?? Object.entries(d.cycleDays).map(([k, v]) => `${model.cycles.find((c) => c.id === k)?.name ?? k}:${v ?? '-'}`).join(' '),
        g, d.templateName, b.label, cls?.name ?? '', b.kind, t(b.start), t(b.end), b.end - b.start, b.netMinutes,
        b.children.map((c) => `${c.label}${c.audience ? ` [${c.audience}]` : ''} ${t(c.start)}-${t(c.end)}`).join('; '),
      ]);
    }
  }
  return rows.map((r) => r.map(csvCell).join(',')).join('\n');
}
