// Integer-minute clock math and local ISO date helpers (no UTC conversion).

export function hm(h: number, m = 0): number {
  return h * 60 + m;
}

/** Parse "7:35", "07:35", "1:20" (with pmHint for school-day 12h times), "13:20". */
export function parseTime(s: string, schoolDay12h = false): number | null {
  const t = s.trim().toLowerCase();
  const m = /^(\d{1,2}):(\d{2})\s*(am|pm)?$/.exec(t);
  if (!m) return null;
  let h = Number(m[1]);
  const min = Number(m[2]);
  if (min > 59 || h > 23) return null;
  if (m[3] === 'pm' && h < 12) h += 12;
  if (m[3] === 'am' && h === 12) h = 0;
  // School-day heuristic for unlabeled 12h times: 1:00-6:59 are afternoon.
  if (!m[3] && schoolDay12h && h >= 1 && h <= 6) h += 12;
  return h * 60 + min;
}

/** 24h "HH:MM" for <input type=time> and data. */
export function fmt24(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** Friendly 12h clock "1:20" (no am/pm), matching how schools print schedules. */
export function fmt12(min: number): string {
  const h = Math.floor(min / 60);
  const m = min % 60;
  const h12 = ((h + 11) % 12) + 1;
  return `${h12}:${String(m).padStart(2, '0')}`;
}

export function fmtRange(a: number, b: number): string {
  return a === b ? fmt12(a) : `${fmt12(a)}–${fmt12(b)}`;
}

export function fmtDuration(min: number): string {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}

/** overlap length of half-open intervals */
export function overlap(a0: number, a1: number, b0: number, b1: number): number {
  return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
}

/** Subtract a set of intervals from [s,e). Returns sorted remaining segments. */
export function subtractIntervals(s: number, e: number, cuts: [number, number][]): [number, number][] {
  let segs: [number, number][] = [[s, e]];
  for (const [c0, c1] of cuts) {
    const next: [number, number][] = [];
    for (const [a, b] of segs) {
      if (c1 <= a || c0 >= b) {
        next.push([a, b]);
        continue;
      }
      if (c0 > a) next.push([a, c0]);
      if (c1 < b) next.push([c1, b]);
    }
    segs = next;
  }
  return segs.filter(([a, b]) => b > a);
}

// ---------- dates ----------

export function parseISO(d: string): { y: number; m: number; day: number } {
  const [y, m, day] = d.split('-').map(Number);
  return { y, m, day };
}

function toDate(d: string): Date {
  const { y, m, day } = parseISO(d);
  return new Date(y, m - 1, day, 12, 0, 0); // noon avoids DST edge cases
}

function fromDate(dt: Date): string {
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function addDays(d: string, n: number): string {
  const dt = toDate(d);
  dt.setDate(dt.getDate() + n);
  return fromDate(dt);
}

/** 1=Mon .. 7=Sun */
export function weekday(d: string): number {
  const w = toDate(d).getDay();
  return w === 0 ? 7 : w;
}

export function compareDates(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function todayISO(): string {
  return fromDate(new Date());
}

export const WEEKDAY_NAMES = ['', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function isValidISO(d: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  return fromDate(toDate(d)) === d;
}

/** Monday of the week containing d */
export function weekStart(d: string): string {
  return addDays(d, 1 - weekday(d));
}
