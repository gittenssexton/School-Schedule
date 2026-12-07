import type { CalendarEntry, Cycle, Model } from './types';
import { addDays, compareDates, weekday } from './time';

export interface CycleDayResult {
  /** 1-based cycle day if the date is a counted day for this cycle, else null */
  day: number | null;
  /** the day that the next counted date would receive */
  nextDay: number;
  reason: string;
}

function mod(n: number, m: number): number {
  return ((n % m) + m) % m;
}

/**
 * Does `date` consume (advance) a cycle day?
 * Weekends, holidays, snow days and special days each have an independent pause/advance rule.
 * An 'instructional' calendar entry on a weekend forces a counted day (e.g. Saturday make-up).
 */
export function advancesOn(cycle: Cycle, date: string, entry?: CalendarEntry): { counts: boolean; why: string } {
  if (entry) {
    if (entry.kind === 'instructional') return { counts: true, why: entry.note || 'instructional (calendar)' };
    const rule = cycle.rules[entry.kind];
    return { counts: rule === 'advance', why: `${entry.kind}${entry.note ? ` (${entry.note})` : ''} — ${rule}` };
  }
  const wd = weekday(date);
  if (!cycle.weekdays.includes(wd)) {
    return { counts: cycle.rules.weekend === 'advance', why: `non-school weekday — ${cycle.rules.weekend}` };
  }
  return { counts: true, why: 'instructional day' };
}

/** Whether a date is a school day at all (independent of any cycle). */
export function isSchoolDay(model: Model, date: string): { school: boolean; entry?: CalendarEntry } {
  const entry = model.calendar.find((c) => c.date === date);
  if (entry) return { school: entry.kind === 'instructional' || entry.kind === 'special', entry };
  const wd = weekday(date);
  const weekdays = model.cycles[0]?.weekdays ?? [1, 2, 3, 4, 5];
  return { school: weekdays.includes(wd) };
}

/**
 * Compute the cycle day for a date by walking from the anchor date.
 * Pure and deterministic; O(|date - anchor|) which is fine for school-year ranges.
 */
export function cycleDayOn(cycle: Cycle, calendar: CalendarEntry[], date: string): CycleDayResult {
  if (cycle.kind === 'weekday') {
    const entry = calendar.find((c) => c.date === date);
    const wd = weekday(date);
    const counted = advancesOn(cycle, date, entry).counts && cycle.weekdays.includes(wd);
    const idx = cycle.weekdays.indexOf(wd);
    const day = counted && idx >= 0 && idx < cycle.length ? idx + 1 : null;
    const nextWd = cycle.weekdays.find((w) => w > wd) ?? cycle.weekdays[0];
    return {
      day,
      nextDay: cycle.weekdays.indexOf(nextWd) + 1,
      reason: day ? `weekday cycle: ${day}` : entry ? `${entry.kind}` : 'not a school weekday',
    };
  }

  const byDate = new Map(calendar.map((c) => [c.date, c]));
  const L = Math.max(1, cycle.length);
  // p = zero-based position of the *most recent* counted day at or before the cursor date
  let p = cycle.anchorDay - 1;
  const cmp = compareDates(date, cycle.anchorDate);

  if (cmp === 0) {
    const entry = byDate.get(date);
    if (entry?.cycleReset?.[cycle.id] != null) p = entry.cycleReset[cycle.id] - 1;
    return { day: mod(p, L) + 1, nextDay: mod(p + 1, L) + 1, reason: 'anchor date' };
  }

  if (cmp > 0) {
    let cur = cycle.anchorDate;
    let lastCounted = true;
    let why = '';
    while (cur !== date) {
      cur = addDays(cur, 1);
      const entry = byDate.get(cur);
      if (entry?.cycleReset?.[cycle.id] != null) {
        p = entry.cycleReset[cycle.id] - 1;
        lastCounted = true;
        why = `reset to day ${p + 1}`;
        continue;
      }
      const a = advancesOn(cycle, cur, entry);
      if (a.counts) p += 1;
      lastCounted = a.counts;
      why = a.why;
    }
    const entry = byDate.get(date);
    const noSchool = entry && (entry.kind === 'holiday' || entry.kind === 'snow');
    const offWeekday = !entry && !cycle.weekdays.includes(weekday(date));
    // A day consumed by an 'advance' rule on a no-school day still has no classes.
    const day = lastCounted && !noSchool && !offWeekday ? mod(p, L) + 1 : null;
    return { day, nextDay: mod(p + 1, L) + 1, reason: why };
  }

  // Before the anchor: walk backwards. p(x-1) = p(x) - (x counts ? 1 : 0). Resets before the anchor are ignored.
  let cur = cycle.anchorDate;
  while (cur !== date) {
    const entry = byDate.get(cur);
    if (advancesOn(cycle, cur, entry).counts) p -= 1;
    cur = addDays(cur, -1);
  }
  const entry = byDate.get(date);
  const a = advancesOn(cycle, date, entry);
  const noSchool = entry && (entry.kind === 'holiday' || entry.kind === 'snow');
  const day = a.counts && !noSchool && cycle.weekdays.includes(weekday(date)) ? mod(p, L) + 1 : null;
  return { day, nextDay: mod(p + 1, L) + 1, reason: a.why };
}

export function allCycleDays(model: Model, date: string): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const c of model.cycles) out[c.id] = cycleDayOn(c, model.calendar, date).day;
  return out;
}

export function cycleDayLabel(cycle: Cycle, day: number | null): string {
  if (day == null) return '—';
  return cycle.dayLabels?.[day - 1] ?? `Day ${day}`;
}
