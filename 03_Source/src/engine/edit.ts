// Pure, immutable edit operations on templates. The UI calls these; tests exercise them directly.
import type { BlockKind, DayTemplate, EmbeddedActivity, TemplateBlock } from './types';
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
