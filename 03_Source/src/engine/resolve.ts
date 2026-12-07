import type {
  BlockKind, DayTemplate, EmbeddedActivity, Model, Overlay, ResolvedBlock, ResolvedChild, ResolvedDay,
  ResolvedOverlay, Settings, TemplateBlock, ValidationIssue,
} from './types';
import { INSTRUCTIONAL_KINDS } from './types';
import { allCycleDays } from './cycles';
import { fmt12, subtractIntervals, weekday } from './time';

export interface LayoutSlot {
  id: string;
  start: number;
  end: number;
  passingBefore: number;
}

/**
 * Sequential layout: each block starts after the previous block ends plus passing time.
 * Changing a duration therefore moves every downstream block by the same delta.
 * Locked blocks keep their anchorStart; the difference is reported as a gap (underfill)
 * or an overlap (overflow) — never hidden by compressing other blocks.
 */
export function layoutBlocks(
  template: Pick<DayTemplate, 'dayStart' | 'dayEnd' | 'blocks' | 'id'>,
  defaultPassing: number,
  ctx: { date?: string; groupId?: string } = {},
): { slots: LayoutSlot[]; issues: ValidationIssue[] } {
  const slots: LayoutSlot[] = [];
  const issues: ValidationIssue[] = [];
  let cursor = template.dayStart;
  template.blocks.forEach((b, i) => {
    const passing = i === 0 ? 0 : Math.max(0, b.passingBefore ?? defaultPassing);
    let start = cursor + passing;
    if (b.locked && b.anchorStart != null) {
      const anchor = b.anchorStart;
      if (start > anchor) {
        const prev = template.blocks[i - 1];
        issues.push({
          severity: 'error',
          rule: 'anchor-overflow',
          message: `"${prev?.label ?? 'Day start'}" runs ${start - anchor} min past the locked start of "${b.label}" (${fmt12(anchor)}).`,
          date: ctx.date, groupId: ctx.groupId, blockId: prev?.id ?? b.id,
          actual: `previous block + passing ends ${fmt12(start)}`,
          expected: `≤ ${fmt12(anchor)}`,
          fixes: [
            `Shorten earlier blocks by ${start - anchor} min`,
            `Remove ${Math.min(start - anchor, passing)} min of passing time`,
            `Unlock "${b.label}" so it moves later`,
          ],
        });
      } else if (start < anchor) {
        issues.push({
          severity: 'info',
          rule: 'anchor-gap',
          message: `${anchor - start} min unscheduled gap before locked "${b.label}" (${fmt12(anchor)}).`,
          date: ctx.date, groupId: ctx.groupId, blockId: b.id,
          actual: `previous block ends ${fmt12(start - passing)}`,
          expected: `${fmt12(anchor)}`,
          fixes: [`Lengthen an earlier block by ${anchor - start} min`, 'Insert a block to fill the gap', 'Leave as intentional gap'],
        });
      }
      start = anchor;
    }
    const end = start + Math.max(0, b.duration);
    slots.push({ id: b.id, start, end, passingBefore: passing });
    cursor = end;
  });
  if (template.dayEnd != null && slots.length) {
    const last = slots[slots.length - 1];
    const lastBlock = template.blocks[template.blocks.length - 1];
    if (last.end > template.dayEnd) {
      issues.push({
        severity: 'error',
        rule: 'day-end-overflow',
        message: `Schedule ends ${fmt12(last.end)}, ${last.end - template.dayEnd} min after the hard stop ${fmt12(template.dayEnd)}.`,
        date: ctx.date, groupId: ctx.groupId, blockId: lastBlock.id,
        actual: fmt12(last.end), expected: `≤ ${fmt12(template.dayEnd)}`,
        fixes: [`Shorten blocks by ${last.end - template.dayEnd} min total`, 'Move the hard stop later'],
      });
    } else if (last.end < template.dayEnd) {
      issues.push({
        severity: 'info',
        rule: 'day-end-underfill',
        message: `Schedule ends ${fmt12(last.end)}, ${template.dayEnd - last.end} min before the hard stop ${fmt12(template.dayEnd)}.`,
        date: ctx.date, groupId: ctx.groupId,
        actual: fmt12(last.end), expected: fmt12(template.dayEnd),
      });
    }
  }
  return { slots, issues };
}

export function isInstructionalKind(kind: BlockKind, settings: Settings): boolean {
  return INSTRUCTIONAL_KINDS.includes(kind) || settings.instructionalKinds.includes(kind);
}

export function childOffset(c: EmbeddedActivity, cycleDays: Record<string, number | null>): number {
  if (c.offsetRotation) {
    const d = cycleDays[c.offsetRotation.cycleId];
    if (d != null) {
      const o = c.offsetRotation.offsets[(d - 1) % Math.max(1, c.offsetRotation.offsets.length)];
      if (o != null) return o;
    }
  }
  return c.offset;
}

export function resolveContent(
  b: TemplateBlock,
  cycleDays: Record<string, number | null>,
): { classId: string | null; note?: string } {
  const c = b.content;
  if (c.mode === 'fixed') return { classId: c.classId, note: b.note };
  if (c.mode === 'rotation') {
    const d = cycleDays[c.cycleId];
    if (d == null) return { classId: null, note: b.note };
    const e = c.sequence[(d - 1) % Math.max(1, c.sequence.length)];
    return { classId: e?.classId ?? null, note: e?.note ?? b.note };
  }
  return { classId: null, note: b.note };
}

/** Compute instructional net minutes and segments per audience for a resolved block. */
export function netInstruction(
  blockKind: BlockKind,
  start: number,
  end: number,
  children: ResolvedChild[],
  settings: Settings,
): { net: number; byAudience: Record<string, number>; segments: Record<string, [number, number][]> } {
  const instructional = isInstructionalKind(blockKind, settings);
  const interrupting = children.filter((c) => !isInstructionalKind(c.kind, settings));
  const audiences = Array.from(new Set(interrupting.map((c) => c.audience ?? '').filter((a) => a)));
  const keys = audiences.length ? audiences : [''];
  const byAudience: Record<string, number> = {};
  const segments: Record<string, [number, number][]> = {};
  for (const a of keys) {
    const cuts = interrupting
      .filter((c) => !c.audience || c.audience === a)
      .map((c) => [Math.max(start, c.start), Math.min(end, c.end)] as [number, number])
      .filter(([x, y]) => y > x)
      .sort((p, q) => p[0] - q[0]);
    const segs = instructional ? subtractIntervals(start, end, cuts) : [];
    segments[a] = segs;
    byAudience[a] = segs.reduce((s, [x, y]) => s + (y - x), 0);
  }
  const net = Math.min(...Object.values(byAudience));
  return { net, byAudience, segments };
}

/** Does an overlay apply to this group on this date / cycle position? */
export function overlayApplies(
  o: Overlay,
  groupId: string,
  date: string | undefined,
  cycleDays: Record<string, number | null>,
): boolean {
  if (o.end <= o.start) return false;
  if (o.groupIds?.length && !o.groupIds.includes(groupId)) return false;
  if (o.weekdays?.length && date && !o.weekdays.includes(weekday(date))) return false;
  if (o.cycleDays) {
    const d = cycleDays[o.cycleDays.cycleId];
    if (d == null || !o.cycleDays.days.includes(d)) return false;
  }
  return true;
}

export function resolveOverlays(
  model: Model, groupId: string, date: string | undefined, cycleDays: Record<string, number | null>,
): ResolvedOverlay[] {
  return (model.overlays ?? [])
    .filter((o) => overlayApplies(o, groupId, date, cycleDays))
    .map((o) => ({
      id: o.id, label: o.label, kind: o.kind, start: o.start, end: o.end, color: o.color,
      reducesInstruction: o.reducesInstruction, visible: o.visible, note: o.note,
    }));
}

export function resolveTemplate(
  model: Model,
  template: DayTemplate,
  cycleDays: Record<string, number | null>,
  ctx: { date?: string; isOverride?: boolean } = {},
): ResolvedDay {
  const { slots, issues } = layoutBlocks(template, model.settings.defaultPassing, { date: ctx.date, groupId: template.groupId });
  const overlays = resolveOverlays(model, template.groupId, ctx.date, cycleDays);
  // Overlays that take instructional time behave like whole-audience interruptions (never drawn as children).
  const overlayCuts: ResolvedChild[] = overlays
    .filter((o) => o.reducesInstruction)
    .map((o) => ({ id: o.id, label: o.label, kind: 'duty' as BlockKind, start: o.start, end: o.end }));
  const blocks: ResolvedBlock[] = template.blocks.map((b, i) => {
    const s = slots[i];
    const { classId, note } = resolveContent(b, cycleDays);
    const children: ResolvedChild[] = b.children.map((c) => {
      const off = childOffset(c, cycleDays);
      return {
        id: c.id, label: c.label, kind: c.kind, classId: c.classId, audience: c.audience || undefined,
        start: s.start + off, end: s.start + off + c.duration,
      };
    });
    const cls = classId ? model.classes.find((k) => k.id === classId) : undefined;
    const kind = cls?.kind ?? b.kind;
    const cuts = overlayCuts.filter((o) => o.start < s.end && o.end > s.start);
    const ni = netInstruction(kind, s.start, s.end, [...children, ...cuts], model.settings);
    return {
      id: b.id,
      label: b.label,
      kind,
      start: s.start,
      end: s.end,
      passingBefore: s.passingBefore,
      locked: !!b.locked,
      classId,
      note,
      children,
      netMinutes: ni.net,
      netByAudience: ni.byAudience,
      segmentsByAudience: ni.segments,
    };
  });
  // nested activity checks
  for (const rb of blocks) {
    const kids = [...rb.children].sort((a, b) => a.start - b.start);
    for (const k of kids) {
      if (k.start < rb.start || k.end > rb.end) {
        issues.push({
          severity: 'error', rule: 'nested-outside-parent',
          message: `"${k.label}" (${fmt12(k.start)}–${fmt12(k.end)}) extends outside "${rb.label}" (${fmt12(rb.start)}–${fmt12(rb.end)}).`,
          date: ctx.date, groupId: template.groupId, blockId: rb.id,
          actual: `${fmt12(k.start)}–${fmt12(k.end)}`, expected: `within ${fmt12(rb.start)}–${fmt12(rb.end)}`,
          fixes: ['Change the activity offset or duration', `Lengthen "${rb.label}"`],
        });
      }
    }
    for (let i = 0; i < kids.length; i++) {
      for (let j = i + 1; j < kids.length; j++) {
        const a = kids[i], c = kids[j];
        const sameAudience = !a.audience || !c.audience || a.audience === c.audience;
        if (sameAudience && c.start < a.end) {
          issues.push({
            severity: 'warning', rule: 'nested-overlap',
            message: `"${a.label}" and "${c.label}" overlap inside "${rb.label}" for the same audience.`,
            date: ctx.date, groupId: template.groupId, blockId: rb.id,
            actual: `${fmt12(c.start)} < ${fmt12(a.end)}`, expected: 'no overlap',
            fixes: ['Give them different audiences (e.g. 1st/2nd lunch)', 'Move one activity'],
          });
        }
      }
    }
  }
  return {
    groupId: template.groupId,
    templateId: template.id,
    templateName: template.name,
    date: ctx.date,
    cycleDays,
    isOverride: !!ctx.isOverride,
    dayStart: template.dayStart,
    dayEnd: template.dayEnd,
    blocks,
    overlays,
    issues,
  };
}

/** Pick the active template for a group on a date (override > calendar special > cycleDays > weekdays > default). */
export function pickTemplate(
  model: Model,
  groupId: string,
  date: string | undefined,
  cycleDays: Record<string, number | null>,
): { template: DayTemplate | null; isOverride: boolean; why: string } {
  if (date) {
    const ov = model.overrides.find((o) => o.date === date && o.groupId === groupId);
    if (ov) return { template: ov.template, isOverride: true, why: `date override: ${ov.note || 'edited for this date'}` };
    const entry = model.calendar.find((c) => c.date === date);
    if (entry?.templateId) {
      const t = model.templates.find((x) => x.id === entry.templateId && x.groupId === groupId);
      if (t) return { template: t, isOverride: false, why: `calendar: ${entry.note || entry.kind}` };
    }
  }
  const mine = model.templates.filter((t) => t.groupId === groupId);
  for (const t of mine) {
    if (t.selector.kind === 'cycleDays') {
      const d = cycleDays[t.selector.cycleId];
      if (d != null && t.selector.days.includes(d)) return { template: t, isOverride: false, why: `cycle day ${d}` };
    }
  }
  if (date) {
    const wd = weekday(date);
    for (const t of mine) {
      if (t.selector.kind === 'weekdays' && t.selector.days.includes(wd)) return { template: t, isOverride: false, why: 'weekday' };
    }
  }
  const def = mine.find((t) => t.selector.kind === 'default');
  if (def) return { template: def, isOverride: false, why: 'default template' };
  return { template: null, isOverride: false, why: 'no template for this group/day' };
}

export function resolveDate(model: Model, groupId: string, date: string): ResolvedDay | null {
  const cycleDays = allCycleDays(model, date);
  const { template, isOverride } = pickTemplate(model, groupId, date, cycleDays);
  if (!template) return null;
  return resolveTemplate(model, template, cycleDays, { date, isOverride });
}
