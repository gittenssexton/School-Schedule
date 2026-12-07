// Pure, immutable edit operations on templates. The UI calls these; tests exercise them directly.
import type { BlockKind, DayTemplate, EmbeddedActivity, Model, TemplateBlock } from './types';
import { layoutBlocks } from './resolve';

let counter = 0;
export function uid(prefix = 'id'): string {
  counter = (counter + 1) % 1e6;
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}${counter.toString(36)}`;
}

function mapBlock(t: DayTemplate, id: string, f: (b: TemplateBlock) => TemplateBlock): DayTemplate {
  return { ...t, blocks: t.blocks.map((b) => (b.id === id ? f(b) : b)) };
}

/** Change a block's duration. Downstream unlocked blocks move by the same delta because layout is sequential. */
export function resizeBlock(t: DayTemplate, id: string, duration: number): DayTemplate {
  return mapBlock(t, id, (b) => ({ ...b, duration: Math.max(0, Math.round(duration)) }));
}

/** Set passing time before a block (undefined = use default; 0 = none). */
export function setPassing(t: DayTemplate, id: string, minutes: number | undefined): DayTemplate {
  return mapBlock(t, id, (b) => ({ ...b, passingBefore: minutes == null ? undefined : Math.max(0, Math.round(minutes)) }));
}

/** Lock a block at its current computed start (or a given time). */
export function lockBlock(t: DayTemplate, id: string, defaultPassing: number, at?: number): DayTemplate {
  const { slots } = layoutBlocks(t, defaultPassing);
  const s = slots.find((x) => x.id === id);
  return mapBlock(t, id, (b) => ({ ...b, locked: true, anchorStart: at ?? s?.start ?? t.dayStart }));
}

export function unlockBlock(t: DayTemplate, id: string): DayTemplate {
  return mapBlock(t, id, (b) => ({ ...b, locked: false }));
}

export function moveBlock(t: DayTemplate, id: string, toIndex: number): DayTemplate {
  const i = t.blocks.findIndex((b) => b.id === id);
  if (i < 0) return t;
  const blocks = [...t.blocks];
  const [b] = blocks.splice(i, 1);
  const j = Math.max(0, Math.min(blocks.length, toIndex));
  blocks.splice(j, 0, b);
  return { ...t, blocks };
}

export function newBlock(label: string, kind: BlockKind, duration: number): TemplateBlock {
  return { id: uid('blk'), label, kind, duration, content: { mode: 'none' }, children: [] };
}

export function insertBlock(t: DayTemplate, block: TemplateBlock, atIndex?: number): DayTemplate {
  const blocks = [...t.blocks];
  blocks.splice(atIndex ?? blocks.length, 0, block);
  return { ...t, blocks };
}

export function removeBlock(t: DayTemplate, id: string): DayTemplate {
  return { ...t, blocks: t.blocks.filter((b) => b.id !== id) };
}

function cloneBlock(b: TemplateBlock): TemplateBlock {
  return {
    ...JSON.parse(JSON.stringify(b)),
    id: uid('blk'),
    children: b.children.map((c) => ({ ...JSON.parse(JSON.stringify(c)), id: uid('emb') })),
  };
}

export function duplicateBlock(t: DayTemplate, id: string): DayTemplate {
  const i = t.blocks.findIndex((b) => b.id === id);
  if (i < 0) return t;
  const copy = cloneBlock(t.blocks[i]);
  copy.locked = false;
  copy.label = `${copy.label} (copy)`;
  return insertBlock(t, copy, i + 1);
}

/** Split a block into two consecutive blocks at `firstMinutes`; total time unchanged. */
export function splitBlock(t: DayTemplate, id: string, firstMinutes: number): DayTemplate {
  const i = t.blocks.findIndex((b) => b.id === id);
  if (i < 0) return t;
  const b = t.blocks[i];
  const a = Math.max(1, Math.min(b.duration - 1, Math.round(firstMinutes)));
  if (b.duration < 2) return t;
  const first: TemplateBlock = { ...b, duration: a, children: b.children.filter((c) => c.offset < a) };
  const second: TemplateBlock = {
    ...cloneBlock(b), duration: b.duration - a, locked: false, passingBefore: 0,
    label: `${b.label} (b)`,
    children: b.children.filter((c) => c.offset >= a).map((c) => ({ ...c, id: uid('emb'), offset: c.offset - a })),
  };
  const blocks = [...t.blocks];
  blocks.splice(i, 1, first, second);
  return { ...t, blocks };
}

export function addEmbedded(t: DayTemplate, blockId: string, act: Omit<EmbeddedActivity, 'id'>): DayTemplate {
  return mapBlock(t, blockId, (b) => ({ ...b, children: [...b.children, { ...act, id: uid('emb') }] }));
}

export function updateEmbedded(t: DayTemplate, blockId: string, childId: string, patch: Partial<EmbeddedActivity>): DayTemplate {
  return mapBlock(t, blockId, (b) => ({
    ...b, children: b.children.map((c) => (c.id === childId ? { ...c, ...patch } : c)),
  }));
}

export function removeEmbedded(t: DayTemplate, blockId: string, childId: string): DayTemplate {
  return mapBlock(t, blockId, (b) => ({ ...b, children: b.children.filter((c) => c.id !== childId) }));
}

export function updateBlock(t: DayTemplate, id: string, patch: Partial<TemplateBlock>): DayTemplate {
  return mapBlock(t, id, (b) => ({ ...b, ...patch }));
}

/** Deep copy of a template with fresh ids for blocks (used by date overrides and model duplication). */
export function cloneTemplate(t: DayTemplate, keepIds = true): DayTemplate {
  const c: DayTemplate = JSON.parse(JSON.stringify(t));
  if (!keepIds) {
    c.id = uid('tpl');
    c.blocks = c.blocks.map((b) => ({ ...b, id: uid('blk'), children: b.children.map((k) => ({ ...k, id: uid('emb') })) }));
  }
  return c;
}

/** Build a rotating sequence where slot `slotIndex` shows item (slotIndex + day) mod n — the classic "drop-down" rotation. */
export function shiftedSequence(classIds: string[], slotIndex: number, cycleLength: number): { classId: string | null }[] {
  const n = classIds.length;
  return Array.from({ length: cycleLength }, (_, d) => ({ classId: n ? classIds[(slotIndex + d) % n] : null }));
}

/**
 * Set a block's start and end clock times directly (typed or nudged from the keyboard).
 * - End time changes the duration; later blocks shift as usual.
 * - Locked blocks: the anchor moves to the new start.
 * - First block: the day start moves.
 * - Otherwise the start is reached by changing the passing time before the block. A start earlier than
 *   the previous block's end is refused (it would require silently shortening another class).
 */
export function setBlockTimes(
  t: DayTemplate, id: string, start: number, end: number, defaultPassing: number,
): { template: DayTemplate; error?: string } {
  const i = t.blocks.findIndex((b) => b.id === id);
  if (i < 0) return { template: t, error: 'Block not found.' };
  if (!Number.isFinite(start) || !Number.isFinite(end)) return { template: t, error: 'Enter valid times.' };
  if (end < start) return { template: t, error: 'End time must be after the start time.' };
  const b = t.blocks[i];
  const duration = Math.round(end - start);
  if (b.locked) {
    return { template: updateBlock(t, id, { anchorStart: Math.round(start), duration }) };
  }
  if (i === 0) {
    return { template: { ...updateBlock(t, id, { duration }), dayStart: Math.round(start) } };
  }
  const { slots } = layoutBlocks(t, defaultPassing);
  const prevEnd = slots[i].start - slots[i].passingBefore;
  const gap = Math.round(start - prevEnd);
  if (gap < 0) {
    const prev = t.blocks[i - 1];
    return {
      template: t,
      error: `"${b.label}" can't start before "${prev.label}" ends (${Math.floor(prevEnd / 60) % 12 || 12}:${String(prevEnd % 60).padStart(2, '0')}). Shorten "${prev.label}" first, or lock this block.`,
    };
  }
  return { template: updateBlock(t, id, { passingBefore: gap, duration }) };
}

/** Move a block's start by `delta` minutes keeping its length (keyboard nudge). */
export function nudgeBlock(t: DayTemplate, id: string, delta: number, defaultPassing: number) {
  const { slots } = layoutBlocks(t, defaultPassing);
  const s = slots.find((x) => x.id === id);
  if (!s) return { template: t, error: 'Block not found.' };
  return setBlockTimes(t, id, s.start + delta, s.end + delta, defaultPassing);
}

/**
 * Swap two classes across a whole rotation: everywhere class `a` appears in a rotating block on `cycleId`
 * in any of the group's master templates, it becomes `b`, and vice versa. Every cycle day changes together,
 * so the rotation pattern stays consistent. Notes stay with their day and slot (a meeting is about the time,
 * not the class). Fixed blocks, other cycles, other groups and one-date overrides are not touched.
 * Returns how many rotation entries changed.
 */
export function swapClassesInCycle(model: Model, groupId: string, cycleId: string, a: string, b: string): { model: Model; changed: number } {
  if (a === b) return { model, changed: 0 };
  let changed = 0;
  const swap = (id: string | null) => (id === a ? b : id === b ? a : id);
  const templates = model.templates.map((t) => {
    if (t.groupId !== groupId) return t;
    return {
      ...t,
      blocks: t.blocks.map((blk) => {
        const c = blk.content;
        if (c.mode !== 'rotation' || c.cycleId !== cycleId) return blk;
        return {
          ...blk,
          content: {
            ...c,
            sequence: c.sequence.map((e) => {
              const n = swap(e.classId);
              if (n !== e.classId) changed++;
              return n === e.classId ? e : { ...e, classId: n };
            }),
          },
        };
      }),
    };
  });
  return { model: changed ? { ...model, templates } : model, changed };
}

/** Exchange the names (and short labels) of two classes. Identity — colors, teacher, plans — stays with each class. */
export function swapClassNames(model: Model, a: string, b: string): Model {
  const A = model.classes.find((c) => c.id === a), B = model.classes.find((c) => c.id === b);
  if (!A || !B || a === b) return model;
  return {
    ...model,
    classes: model.classes.map((c) => (c.id === a ? { ...c, name: B.name, short: B.short } : c.id === b ? { ...c, name: A.name, short: A.short } : c)),
  };
}
