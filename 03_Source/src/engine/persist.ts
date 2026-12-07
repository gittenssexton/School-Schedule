import type { Model } from './types';
import { MODEL_VERSION } from './types';
import { modelIssues } from './validate';
import { uid } from './edit';

export interface ExportFile {
  format: 'school-schedule-builder';
  formatVersion: number;
  exportedAt: string;
  model: Model;
}

export function exportModel(model: Model): string {
  const f: ExportFile = { format: 'school-schedule-builder', formatVersion: MODEL_VERSION, exportedAt: new Date().toISOString(), model };
  return JSON.stringify(f, null, 2);
}

/** Bring older model versions up to date. Version 1 is the first format; hook kept for future migrations. */
export function migrate(raw: any): Model {
  const m = { ...raw };
  if (m.version == null) m.version = 1;
  m.settings = {
    defaultPassing: 0, defaultLunchMinutes: 30, cafeteriaWindows: [], instructionalKinds: [],
    ...(m.settings ?? {}),
  };
  for (const k of ['groups', 'teachers', 'classes', 'cycles', 'templates', 'calendar', 'overrides', 'overlays'])
    if (!Array.isArray(m[k])) m[k] = [];
  for (const t of m.templates) for (const b of t.blocks ?? []) {
    if (!Array.isArray(b.children)) b.children = [];
    if (!b.content) b.content = { mode: 'none' };
  }
  m.version = MODEL_VERSION;
  return m as Model;
}

export function parseImport(text: string): { model?: Model; errors: string[]; warnings: string[] } {
  let data: any;
  try {
    data = JSON.parse(text);
  } catch (e) {
    return { errors: [`Not valid JSON: ${(e as Error).message}`], warnings: [] };
  }
  const raw = data?.format === 'school-schedule-builder' ? data.model : data;
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.templates) || !Array.isArray(raw.groups))
    return { errors: ['File does not look like a School Schedule Builder model (missing groups/templates).'], warnings: [] };
  if (typeof raw.version === 'number' && raw.version > MODEL_VERSION)
    return { errors: [`Model version ${raw.version} is newer than this app supports (${MODEL_VERSION}).`], warnings: [] };
  const model = migrate(raw);
  const issues = modelIssues(model);
  const errors = issues.filter((i) => i.severity === 'error').map((i) => i.message);
  const warnings = issues.filter((i) => i.severity !== 'error').map((i) => i.message);
  if (errors.length) return { errors, warnings };
  return { model, errors: [], warnings };
}

export function duplicateModel(m: Model, name?: string): Model {
  const c: Model = JSON.parse(JSON.stringify(m));
  const now = new Date().toISOString();
  c.id = uid('mdl');
  c.name = name ?? `${m.name} (copy)`;
  c.createdAt = now;
  c.updatedAt = now;
  return c;
}
