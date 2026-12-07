import type {
  Appearance, BlockContent, BlockKind, ClassDef, Cycle, DayTemplate, EmbeddedActivity, Model, RotationEntry, TemplateBlock,
} from '../engine/types';
import { MODEL_VERSION } from '../engine/types';
import { defaultAppearance } from '../engine/appearance';

export const FIXTURE_DATE = '2026-12-06T00:00:00.000Z';

export function baseModel(id: string, name: string, extra: Partial<Model> = {}): Model {
  return {
    version: MODEL_VERSION,
    id,
    name,
    createdAt: FIXTURE_DATE,
    updatedAt: FIXTURE_DATE,
    settings: { defaultPassing: 0, defaultLunchMinutes: 30, cafeteriaWindows: [], instructionalKinds: [] },
    groups: [],
    teachers: [],
    classes: [],
    cycles: [],
    templates: [],
    calendar: [],
    overrides: [],
    overlays: [],
    ...extra,
  };
}

export function cls(id: string, name: string, short: string, kind: BlockKind, color: string | number, extra: Partial<ClassDef> = {}): ClassDef {
  const appearance: Appearance =
    typeof color === 'number' ? defaultAppearance(color) : { ...defaultAppearance(0), primary: color, secondary: '#333333' };
  return { id, name, short, kind, appearance, ...extra };
}

export function blk(
  id: string, label: string, kind: BlockKind, duration: number,
  opts: { content?: BlockContent; children?: EmbeddedActivity[]; lockAt?: number; passing?: number; note?: string } = {},
): TemplateBlock {
  return {
    id, label, kind, duration,
    content: opts.content ?? { mode: 'none' },
    children: opts.children ?? [],
    ...(opts.lockAt != null ? { locked: true, anchorStart: opts.lockAt } : {}),
    ...(opts.passing != null ? { passingBefore: opts.passing } : {}),
    ...(opts.note ? { note: opts.note } : {}),
  };
}

export function rot(cycleId: string, seq: (string | null | RotationEntry)[]): BlockContent {
  return {
    mode: 'rotation', cycleId,
    sequence: seq.map((s) => (s == null || typeof s === 'string' ? { classId: s } : s)),
  };
}

export function fixed(classId: string): BlockContent {
  return { mode: 'fixed', classId };
}

export function counterCycle(id: string, name: string, length: number, anchorDate: string, extra: Partial<Cycle> = {}): Cycle {
  return {
    id, name, kind: 'counter', length, anchorDate, anchorDay: 1,
    weekdays: [1, 2, 3, 4, 5],
    rules: { weekend: 'pause', holiday: 'pause', snow: 'pause', special: 'advance' },
    ...extra,
  };
}

export function tpl(id: string, name: string, groupId: string, dayStart: number, blocks: TemplateBlock[], extra: Partial<DayTemplate> = {}): DayTemplate {
  return { id, name, groupId, dayStart, selector: { kind: 'default' }, blocks, ...extra };
}
