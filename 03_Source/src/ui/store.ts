import { useCallback, useEffect, useRef, useState } from 'react';
import type { DayTemplate, Model, PersonalPlan } from '../engine/types';
import { migrate } from '../engine/persist';
import { reference01, reference02, reference03, reference04, reference05, reference06 } from '../fixtures/references';
import { demoFourGrades } from '../fixtures/demo';

const LIB_KEY = 'ssb.library.v1';
const PLAN_KEY = 'ssb.personalPlans.v1';
const HISTORY_LIMIT = 100;

export interface Library {
  activeId: string;
  models: Model[];
  /** Reference fixture ids this library has already been offered, so a deleted reference is not re-added. */
  seenFixtures?: string[];
}

export function seedModels(): Model[] {
  return [demoFourGrades(), reference02(), reference03(), reference01(), reference04(), reference05(), reference06()];
}

/** References added after a library was first saved are offered once (appended), never re-added after deletion. */
export function addNewReferences(lib: Library): Library {
  const seed = seedModels();
  const seen = new Set(lib.seenFixtures ?? ['fx_ref01', 'fx_ref02', 'fx_ref03', 'fx_ref04', ...lib.models.map((m) => m.id)]);
  const added = seed.filter((m) => m.id.startsWith('fx_') && !seen.has(m.id) && !lib.models.some((x) => x.id === m.id));
  return { ...lib, models: [...lib.models, ...added], seenFixtures: [...seen, ...seed.map((m) => m.id)].filter((v, i, a) => a.indexOf(v) === i) };
}

function loadLibrary(): Library {
  try {
    const raw = localStorage.getItem(LIB_KEY);
    if (raw) {
      const lib = JSON.parse(raw) as Library;
      if (Array.isArray(lib.models) && lib.models.length) {
        lib.models = lib.models.map(migrate);
        if (!lib.models.some((m) => m.id === lib.activeId)) lib.activeId = lib.models[0].id;
        return addNewReferences(lib);
      }
    }
  } catch {
    /* fall through to seed */
  }
  const models = seedModels();
  return { activeId: models[0].id, models, seenFixtures: models.map((m) => m.id) };
}

export type TemplateRef = { type: 'master'; id: string } | { type: 'override'; id: string };

export function getTemplate(model: Model, ref: TemplateRef | null): DayTemplate | null {
  if (!ref) return null;
  if (ref.type === 'master') return model.templates.find((t) => t.id === ref.id) ?? null;
  return model.overrides.find((o) => o.id === ref.id)?.template ?? null;
}

export function setTemplate(model: Model, ref: TemplateRef, t: DayTemplate): Model {
  if (ref.type === 'master') return { ...model, templates: model.templates.map((x) => (x.id === ref.id ? t : x)) };
  return { ...model, overrides: model.overrides.map((o) => (o.id === ref.id ? { ...o, template: t } : o)) };
}

interface LibState {
  lib: Library;
  past: Model[];
  future: Model[];
}

export function useLibrary() {
  const [st, setSt] = useState<LibState>(() => ({ lib: loadLibrary(), past: [], future: [] }));
  const [saved, setSaved] = useState<'saved' | 'saving' | 'error'>('saved');
  const timer = useRef<number | undefined>(undefined);
  const lib = st.lib;

  useEffect(() => {
    setSaved('saving');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      try {
        localStorage.setItem(LIB_KEY, JSON.stringify(lib));
        setSaved('saved');
      } catch {
        setSaved('error');
      }
    }, 300);
  }, [lib]);

  const model = lib.models.find((m) => m.id === lib.activeId) ?? lib.models[0];

  const replaceActive = (l: Library, m: Model): Library => ({ ...l, models: l.models.map((x) => (x.id === l.activeId ? m : x)) });
  const active = (l: Library) => l.models.find((m) => m.id === l.activeId)!;

  /** Apply an edit to the active model as one undoable step. */
  const update = useCallback((f: (m: Model) => Model) => {
    setSt((s) => {
      const cur = active(s.lib);
      const next = f(cur);
      if (next === cur) return s;
      const stamped = { ...next, updatedAt: new Date().toISOString() };
      return { lib: replaceActive(s.lib, stamped), past: [...s.past.slice(-HISTORY_LIMIT + 1), cur], future: [] };
    });
  }, []);

  const undo = useCallback(() => {
    setSt((s) => {
      if (!s.past.length) return s;
      const prev = s.past[s.past.length - 1];
      return { lib: replaceActive(s.lib, prev), past: s.past.slice(0, -1), future: [active(s.lib), ...s.future] };
    });
  }, []);

  const redo = useCallback(() => {
    setSt((s) => {
      if (!s.future.length) return s;
      return { lib: replaceActive(s.lib, s.future[0]), past: [...s.past, active(s.lib)], future: s.future.slice(1) };
    });
  }, []);

  const selectModel = useCallback((id: string) => {
    setSt((s) => ({ lib: { ...s.lib, activeId: id }, past: [], future: [] }));
  }, []);

  const addModel = useCallback((m: Model, activate = true) => {
    setSt((s) => ({
      lib: { ...s.lib, activeId: activate ? m.id : s.lib.activeId, models: [...s.lib.models, m] },
      past: activate ? [] : s.past, future: activate ? [] : s.future,
    }));
  }, []);

  const removeModel = useCallback((id: string) => {
    setSt((s) => {
      const models = s.lib.models.filter((m) => m.id !== id);
      if (!models.length) models.push(...seedModels());
      const activeId = s.lib.activeId === id ? models[0].id : s.lib.activeId;
      return { lib: { ...s.lib, activeId, models }, past: [], future: [] };
    });
  }, []);

  const renameModel = useCallback((id: string, name: string) => {
    setSt((s) => ({ ...s, lib: { ...s.lib, models: s.lib.models.map((m) => (m.id === id ? { ...m, name, updatedAt: new Date().toISOString() } : m)) } }));
  }, []);

  /**
   * Replace the models with a list merged from account sync (another device's changes). Not an undo step:
   * if the open model itself changed, its undo history no longer applies and is cleared.
   */
  const setModelsFromSync = useCallback((models: Model[]) => {
    setSt((s) => {
      const activeId = models.some((m) => m.id === s.lib.activeId) ? s.lib.activeId : models[0].id;
      const before = s.lib.models.find((m) => m.id === s.lib.activeId);
      const after = models.find((m) => m.id === activeId);
      const keepHistory = activeId === s.lib.activeId && before === after;
      return { lib: { ...s.lib, activeId, models }, past: keepHistory ? s.past : [], future: keepHistory ? s.future : [] };
    });
  }, []);

  return {
    lib, model, update, undo, redo, canUndo: st.past.length > 0, canRedo: st.future.length > 0, saved,
    selectModel, addModel, removeModel, renameModel, setModelsFromSync,
  };
}

// ---------- personal plans: separate storage, never touches models ----------
export function usePersonalPlans() {
  const [plans, setPlans] = useState<PersonalPlan[]>(() => {
    try {
      return JSON.parse(localStorage.getItem(PLAN_KEY) ?? '[]');
    } catch {
      return [];
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem(PLAN_KEY, JSON.stringify(plans));
    } catch {
      /* ignore */
    }
  }, [plans]);
  return { plans, setPlans };
}

// Files go through host.tsx so saving also works inside claude.ai.
export { download } from './host';
