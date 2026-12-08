// Two "devices" share one fake store that behaves like the claude.ai db: whole-document set, delete,
// get, and onSnapshot listeners receiving added / modified / removed changes from other writers.
import { describe, expect, it } from 'vitest';
import type { Model, PersonalPlan } from '../engine/types';
import { reference02, reference03 } from '../fixtures/references';
import { AccountSync, type Change, type Collection, type KeyValue, type QuerySnap, type Snap, type SyncStatus } from './account';

class FakeStore {
  docs = new Map<string, Record<string, unknown>>();
  listeners = new Set<(c: Change[]) => void>();
  writes = 0;
  failNext: string | null = null;
  collection(): Collection {
    const snap = (id: string, body: Record<string, unknown>): Snap => ({ id, exists: true, data: () => JSON.parse(JSON.stringify(body)) });
    const emit = (c: Change) => this.listeners.forEach((l) => l([c]));
    return {
      doc: (id) => ({
        set: async (d) => {
          if (this.failNext) { const code = this.failNext; this.failNext = null; throw { code }; }
          const type = this.docs.has(id) ? 'modified' : 'added';
          this.docs.set(id, JSON.parse(JSON.stringify(d)));
          this.writes++;
          emit({ type, doc: snap(id, d) });
        },
        delete: async () => {
          const old = this.docs.get(id);
          this.docs.delete(id);
          if (old) emit({ type: 'removed', doc: snap(id, old) });
        },
      }),
      get: async (): Promise<QuerySnap> => {
        const docs = [...this.docs].map(([id, b]) => snap(id, b));
        return { docs, docChanges: () => docs.map((doc) => ({ type: 'added' as const, doc })), metadata: { hasPendingWrites: false, fromCache: false } };
      },
      onSnapshot: (next) => {
        const l = (changes: Change[]) => next({ docs: [], docChanges: () => changes, metadata: { hasPendingWrites: false, fromCache: false } });
        this.listeners.add(l);
        return () => this.listeners.delete(l);
      },
    };
  }
}

class Device {
  models: Model[];
  plans: PersonalPlan[] = [];
  status: SyncStatus = { kind: 'local', text: '' };
  kvData = new Map<string, string>();
  kv: KeyValue = { getItem: (k) => this.kvData.get(k) ?? null, setItem: (k, v) => void this.kvData.set(k, v) };
  sync: AccountSync;
  constructor(store: FakeStore, models: Model[]) {
    this.models = models;
    this.sync = new AccountSync(store.collection(), 'user-1', {
      getModels: () => this.models,
      getPlans: () => this.plans,
      setModels: (m) => { this.models = m; },
      setPlans: (p) => { this.plans = p; },
      onStatus: (s) => { this.status = s; },
    }, this.kv);
  }
  edit(id: string, name: string) {
    this.models = this.models.map((m) => (m.id === id ? { ...m, name, updatedAt: new Date(Date.now() + 1000).toISOString() } : m));
  }
}
const names = (d: Device) => d.models.map((m) => m.name).sort();

describe('account sync between two devices (fake store)', () => {
  it('a new device downloads the library; edits and deletes travel both ways', async () => {
    const store = new FakeStore();
    const laptop = new Device(store, [reference02(), reference03()]);
    await laptop.sync.start();
    expect(store.docs.size).toBe(2);
    expect(laptop.status.kind).toBe('synced');

    const phone = new Device(store, [reference02(), reference03()]); // untouched built-ins on the phone
    await phone.sync.start();
    expect(names(phone)).toEqual(names(laptop));
    expect(store.writes).toBe(2); // the phone had nothing new to upload

    laptop.edit('fx_ref02', 'Ref 02 (edited on laptop)');
    await laptop.sync.flush();
    expect(phone.models.find((m) => m.id === 'fx_ref02')?.name).toBe('Ref 02 (edited on laptop)');

    phone.models = phone.models.filter((m) => m.id !== 'fx_ref03');
    await phone.sync.flush();
    expect(laptop.models.map((m) => m.id)).toEqual(['fx_ref02']);
    expect(store.docs.has('ssb_meta')).toBe(true);
  });

  it('local edits made before first sync are kept as a copy, not overwritten', async () => {
    const store = new FakeStore();
    const laptop = new Device(store, [reference02()]);
    laptop.edit('fx_ref02', 'Laptop version');
    await laptop.sync.start();

    const phone = new Device(store, [reference02()]);
    phone.edit('fx_ref02', 'Phone version');
    await phone.sync.start();
    expect(names(phone)).toEqual(['Laptop version', 'Phone version (from this device)']);
    expect(names(laptop)).toEqual(['Laptop version', 'Phone version (from this device)']);
  });

  it('a device that was offline does not bring back a model deleted elsewhere', async () => {
    const store = new FakeStore();
    const a = new Device(store, [reference02(), reference03()]);
    await a.sync.start();
    const b = new Device(store, [reference02(), reference03()]);
    await b.sync.start();
    b.sync.stop(); // b goes offline, still holding Ref 03

    a.models = a.models.filter((m) => m.id !== 'fx_ref03');
    await a.sync.flush();

    const b2 = new Device(store, b.models); // b comes back (same device memory)
    b2.kvData = b.kvData;
    b2.sync = new AccountSync(store.collection(), 'user-1', {
      getModels: () => b2.models, getPlans: () => b2.plans, setModels: (m) => { b2.models = m; }, setPlans: (p) => { b2.plans = p; }, onStatus: () => {},
    }, b2.kv);
    await b2.sync.start();
    expect(b2.models.map((m) => m.id)).toEqual(['fx_ref02']);
    expect(store.docs.has('ssb_m_fx_ref03')).toBe(false);
  });

  it('personal plans sync and merge', async () => {
    const store = new FakeStore();
    const a = new Device(store, [reference02()]);
    a.plans = [{ id: 'p1', modelId: 'fx_ref02', date: '2026-12-07', groupId: 'g', blockId: 'b', segments: [] }];
    await a.sync.start();
    const b = new Device(store, [reference02()]);
    b.plans = [{ id: 'p2', modelId: 'fx_ref02', date: '2026-12-08', groupId: 'g', blockId: 'b', segments: [] }];
    await b.sync.start();
    expect(b.plans.map((p) => p.id).sort()).toEqual(['p1', 'p2']);
    expect(a.plans.map((p) => p.id).sort()).toEqual(['p1', 'p2']);
  });

  it('a full store is reported and nothing local is lost', async () => {
    const store = new FakeStore();
    store.failNext = 'quota_exceeded';
    const d = new Device(store, [reference02()]);
    await d.sync.start();
    expect(d.status.kind).toBe('problem');
    expect(d.status.text).toMatch(/storage is full/);
    expect(d.models).toHaveLength(1);
  });
});
