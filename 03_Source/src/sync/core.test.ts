import { describe, expect, it } from 'vitest';
import type { Model, PersonalPlan } from '../engine/types';
import { reference02 } from '../fixtures/references';
import { applyRemoteDelete, applyRemoteModel, docIdFor, emptyState, markPut, mergePlans, pendingWrites } from './core';

const at = (iso: string) => iso;
const edit = (m: Model, name: string, when: string): Model => ({ ...m, name, updatedAt: at(when) });
let n = 0;
const opts = (initial: boolean, pristine = false) => ({ initial, isPristine: () => pristine, newId: () => `copy_${++n}`, now: () => Date.parse('2026-12-07T12:00:00Z') });

describe('account sync: models', () => {
  const base = reference02();
  const k = docIdFor(base.id);

  it('document ids only use characters the store allows', () => {
    expect(docIdFor('model a/b#1')).toBe('ssb_m_model_a_b_1');
  });

  it('a model only in the store is added; identical copies just become synced', () => {
    const st = emptyState();
    const r1 = applyRemoteModel([], k, base, st, opts(true));
    expect(r1.models).toHaveLength(1);
    const other = { ...base, updatedAt: '2030-01-01T00:00:00Z' }; // same content, different save time
    const r2 = applyRemoteModel([base], k, other, emptyState(), opts(true));
    expect(r2.changed).toBe(false);
  });

  it('first contact: the store copy wins and a locally edited copy is kept, never lost', () => {
    const local = edit(base, 'My edits', '2026-12-07T10:00:00Z');
    const remote = edit(base, 'From phone', '2026-12-07T09:00:00Z');
    const st = emptyState();
    const r = applyRemoteModel([local], k, remote, st, opts(true));
    expect(r.models.map((m) => m.name)).toEqual(['From phone', 'My edits (from this device)']);
    expect(r.models[1].id).not.toBe(base.id);
    // the copy is new to the store, so it is queued for upload
    expect(pendingWrites(r.models, st).puts.map((p) => p.model.name)).toEqual(['My edits (from this device)']);
  });

  it('first contact with an untouched built-in model: replaced without a copy', () => {
    const remote = edit(base, 'From phone', '2026-12-07T09:00:00Z');
    const r = applyRemoteModel([base], k, remote, emptyState(), opts(true, true));
    expect(r.models.map((m) => m.name)).toEqual(['From phone']);
  });

  it('after first contact the newer edit wins', () => {
    const st = emptyState();
    markPut(st, k, base);
    const newer = edit(base, 'Newer', '2026-12-07T11:00:00Z');
    const older = edit(base, 'Older', '2026-12-07T08:00:00Z');
    expect(applyRemoteModel([older], k, newer, st, opts(false)).models[0].name).toBe('Newer');
    const st2 = emptyState();
    markPut(st2, k, base);
    const keep = applyRemoteModel([newer], k, older, st2, opts(false));
    expect(keep.changed).toBe(false);
    expect(pendingWrites(keep.models, st2).puts).toHaveLength(1); // this device pushes its newer copy
  });

  it('local deletes are queued; remote deletes remove the model unless it was edited afterwards', () => {
    const st = emptyState();
    markPut(st, k, base);
    expect(pendingWrites([], st).deletes).toEqual([k]);

    const st2 = emptyState();
    markPut(st2, k, base);
    const gone = applyRemoteDelete([base], k, st2, Date.parse('2026-12-07T12:00:00Z'));
    expect(gone.models).toEqual([]);
    const later = edit(base, 'Edited after delete', '2026-12-07T13:00:00Z');
    expect(applyRemoteDelete([later], k, emptyState(), Date.parse('2026-12-07T12:00:00Z')).models).toHaveLength(1);
  });

  it('a stale copy in the store does not bring back a model deleted here', () => {
    const st = emptyState();
    st.tomb[k] = Date.parse('2026-12-07T12:00:00Z');
    const stale = edit(base, 'Stale', '2026-12-07T09:00:00Z');
    expect(applyRemoteModel([], k, stale, st, opts(false)).models).toEqual([]);
  });
});

describe('account sync: personal plans', () => {
  const p = (id: string, note: string): PersonalPlan => ({ id, modelId: 'm', date: '2026-12-07', groupId: 'g', blockId: 'b', segments: [{ id: 's', label: note, minutes: 10 }] });

  it('first sync keeps plans from both devices', () => {
    expect(mergePlans(null, [p('a', 'laptop')], [p('b', 'phone')]).map((x) => x.id).sort()).toEqual(['a', 'b']);
  });

  it('a change on one side wins; a delete on one side sticks; both changed → store wins', () => {
    const base = [p('a', 'v1'), p('b', 'v1'), p('c', 'v1')];
    const local = [p('a', 'local'), p('b', 'v1')]; // edited a, deleted c
    const remote = [p('a', 'v1'), p('b', 'remote'), p('c', 'v1')]; // edited b
    const out = mergePlans(base, local, remote);
    expect(out.map((x) => [x.id, x.segments[0].label])).toEqual([['a', 'local'], ['b', 'remote']]);
    const both = mergePlans([p('a', 'v1')], [p('a', 'L')], [p('a', 'R')]);
    expect(both[0].segments[0].label).toBe('R');
  });
});
