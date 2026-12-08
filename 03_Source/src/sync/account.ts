// Account sync: when the app runs as a claude.ai artifact, the model library and personal plans are kept
// in the signed-in person's private store (data/users/<id>/), so every device they open it on sees the
// same models. Outside claude.ai (dev server, a downloaded build) none of this runs and storage stays
// in the browser exactly as before. Merge rules live in core.ts; AccountSync moves documents and is
// tested against a fake store standing in for two devices (account.test.ts).
import { useEffect, useRef, useState } from 'react';
import type { Model, PersonalPlan } from '../engine/types';
import { migrate } from '../engine/persist';
import { uid as newUid } from '../engine/edit';
import { seedModels } from '../ui/store';
import {
  META_DOC, MODEL_PREFIX, PLANS_DOC, applyRemoteDelete, applyRemoteModel, bare, emptyState, markDeleted, markPut,
  mergePlans, pendingWrites, stamp, type SyncState,
} from './core';

export type SyncKind = 'local' | 'connecting' | 'synced' | 'syncing' | 'problem';
export interface SyncStatus { kind: SyncKind; text: string }

/* The parts of the claude.ai `db` capability used here. */
export interface Snap { id: string; exists: boolean; data(): Record<string, unknown> | undefined }
export interface Change { type: 'added' | 'modified' | 'removed'; doc: Snap }
export interface QuerySnap { docs: Snap[]; docChanges(): Change[]; metadata: { hasPendingWrites: boolean; fromCache: boolean } }
export interface DocRef { set(d: Record<string, unknown>): Promise<void>; delete(): Promise<void> }
export interface Collection {
  doc(id: string): DocRef;
  get(): Promise<QuerySnap>;
  onSnapshot(next: (s: QuerySnap) => void, error?: (e: { code?: string }) => void): () => void;
}
/** Where this device remembers what it last synced (localStorage in the app). */
export interface KeyValue { getItem(k: string): string | null; setItem(k: string, v: string): void }

const STATE_KEY = 'ssb.sync.v1';

function problemText(e: unknown): string {
  const code = (e as { code?: string } | null)?.code;
  if (code === 'quota_exceeded') return 'Account storage is full. Saved on this device; delete or export a model.';
  if (code === 'invalid_argument') return 'Sync refused (this link may be view-only). Saved on this device.';
  if (code === 'revoked' || code === 'not_granted') return 'Saved on this device only.';
  return 'Sync paused; saved on this device. Will retry.';
}

/** Parse a model document from the store; anything malformed is ignored rather than trusted. */
function readModel(s: Snap): Model | null {
  try {
    const m = s.data()?.model as Model | undefined;
    if (!m || typeof m !== 'object' || typeof m.id !== 'string' || !Array.isArray(m.templates)) return null;
    return migrate(m);
  } catch {
    return null;
  }
}

let pristineCache: Map<string, string> | null = null;
function isPristine(m: Model): boolean {
  pristineCache ??= new Map(seedModels().map((x) => [x.id, bare(x)]));
  return pristineCache.get(m.id) === bare(m);
}

export interface SyncHost {
  getModels(): Model[];
  getPlans(): PersonalPlan[];
  /** replace the library's models with a merged list (not an undo step) */
  setModels(models: Model[]): void;
  setPlans(plans: PersonalPlan[]): void;
  onStatus(s: SyncStatus): void;
}

export class AccountSync {
  private st: SyncState;
  private ready = false;
  private busy = false;
  private again = false;
  private unsub?: () => void;
  private retry?: ReturnType<typeof setTimeout>;

  constructor(private col: Collection, private uid: string, private host: SyncHost, private kv: KeyValue | null) {
    this.st = this.load();
  }

  private load(): SyncState {
    try {
      const all = JSON.parse(this.kv?.getItem(STATE_KEY) ?? '{}');
      return { ...emptyState(), ...(all[this.uid] ?? {}) };
    } catch {
      return emptyState();
    }
  }
  private save() {
    try {
      const all = JSON.parse(this.kv?.getItem(STATE_KEY) ?? '{}');
      all[this.uid] = this.st;
      this.kv?.setItem(STATE_KEY, JSON.stringify(all));
    } catch {
      /* the store still has everything; this device just re-checks next time */
    }
  }

  /** First read, merge, upload what the store lacks, then listen for other devices. */
  async start(): Promise<void> {
    this.host.onStatus({ kind: 'connecting', text: 'Connecting to your account…' });
    const slow = setTimeout(() => this.host.onStatus({ kind: 'problem', text: 'Account not reachable yet. Saved on this device.' }), 10000);
    let snap: QuerySnap;
    try {
      snap = await this.col.get();
    } catch (e) {
      clearTimeout(slow);
      this.host.onStatus({ kind: 'problem', text: problemText(e) });
      return;
    }
    clearTimeout(slow);
    this.absorb(snap.docs.map((doc) => ({ type: 'added' as const, doc })), true);
    this.ready = true;
    await this.flush();
    this.unsub = this.col.onSnapshot(
      (q) => {
        if (q.metadata.hasPendingWrites) return;
        if (this.absorb(q.docChanges(), false)) this.host.onStatus({ kind: 'synced', text: 'Updated from your other device' });
      },
      (e) => this.host.onStatus({ kind: 'problem', text: problemText(e) }),
    );
  }

  stop() {
    this.unsub?.();
    clearTimeout(this.retry);
    this.ready = false;
  }

  /** Upload local changes (models changed or deleted since the last sync, and personal plans). */
  async flush(): Promise<void> {
    if (!this.ready) return;
    if (this.busy) { this.again = true; return; }
    this.busy = true;
    try {
      const models = this.host.getModels(), plans = this.host.getPlans();
      const { puts, deletes } = pendingWrites(models, this.st);
      const plansDirty = JSON.stringify(plans) !== JSON.stringify(this.st.plansBase ?? []);
      if (puts.length || deletes.length || plansDirty) this.host.onStatus({ kind: 'syncing', text: 'Syncing…' });
      for (const p of puts) {
        await this.col.doc(p.docId).set({ model: JSON.parse(JSON.stringify(p.model)), updatedAt: stamp(p.model) });
        markPut(this.st, p.docId, p.model);
      }
      if (deletes.length) {
        const now = Date.now();
        for (const k of deletes) { await this.col.doc(k).delete(); markDeleted(this.st, k, now); }
        await this.col.doc(META_DOC).set({ deleted: { ...this.st.tomb } });
      }
      if (plansDirty) {
        await this.col.doc(PLANS_DOC).set({ plans: JSON.parse(JSON.stringify(plans)), updatedAt: Date.now() });
        this.st.plansBase = plans;
      }
      this.save();
      this.host.onStatus({ kind: 'synced', text: 'Synced to your Claude account' });
    } catch (e) {
      this.host.onStatus({ kind: 'problem', text: problemText(e) });
      const code = (e as { code?: string } | null)?.code;
      if (!code || code === 'unavailable') this.retry = setTimeout(() => void this.flush(), 5000 + Math.random() * 3000);
    } finally {
      this.busy = false;
      if (this.again) { this.again = false; await this.flush(); }
    }
  }

  /** Apply documents from the store to the local library and plans. Returns whether models changed. */
  absorb(docs: Change[], initial: boolean): boolean {
    let models = this.host.getModels();
    let changed = false;
    const mo = { initial, isPristine, newId: () => newUid('model'), now: () => Date.now() };
    const meta = docs.find((d) => d.doc.id === META_DOC && d.type !== 'removed');
    if (meta) {
      const deleted = (meta.doc.data()?.deleted ?? {}) as Record<string, unknown>;
      for (const [k, t] of Object.entries(deleted)) {
        if (typeof t !== 'number') continue;
        if (docs.some((d) => d.doc.id === k && d.type !== 'removed')) { this.st.tomb[k] = Math.max(this.st.tomb[k] ?? 0, t); continue; }
        const r = applyRemoteDelete(models, k, this.st, t);
        models = r.models; changed ||= r.changed;
      }
    }
    for (const d of docs) {
      const id = d.doc.id;
      if (id.startsWith(MODEL_PREFIX)) {
        if (d.type === 'removed') {
          const r = applyRemoteDelete(models, id, this.st, this.st.tomb[id] ?? Date.now());
          models = r.models; changed ||= r.changed;
        } else {
          const m = readModel(d.doc);
          if (!m) continue;
          const r = applyRemoteModel(models, id, m, this.st, mo);
          models = r.models; changed ||= r.changed;
        }
      } else if (id === PLANS_DOC && d.type !== 'removed') {
        const remote = d.doc.data()?.plans;
        if (!Array.isArray(remote)) continue;
        const local = this.host.getPlans();
        const merged = mergePlans(this.st.plansBase, local, remote as PersonalPlan[]);
        this.st.plansBase = remote as PersonalPlan[];
        if (JSON.stringify(merged) !== JSON.stringify(local)) this.host.setPlans(merged);
      }
    }
    if (changed) this.host.setModels(models.length ? models : seedModels());
    this.save();
    return changed;
  }
}

interface Runtime { use(name: string): Promise<unknown> }

/** React wiring: connect once inside claude.ai, push changes about a second after they stop. */
export function useAccountSync(opts: {
  models: Model[];
  plans: PersonalPlan[];
  setModels: (models: Model[]) => void;
  setPlans: (plans: PersonalPlan[]) => void;
}): SyncStatus {
  const [status, setStatus] = useState<SyncStatus>({ kind: 'local', text: '' });
  const live = useRef(opts);
  live.current = opts;
  const syncRef = useRef<AccountSync | null>(null);
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => {
    const runtime = (window as unknown as { claude?: Runtime }).claude;
    if (!runtime?.use) return; // not inside claude.ai: local storage only
    let stopped = false;
    (async () => {
      setStatus({ kind: 'connecting', text: 'Connecting to your account…' });
      type Db = { collection(p: string): Collection };
      type User = { id(): Promise<string | null> };
      const [db, user] = await Promise.all([runtime.use('db'), runtime.use('user')])
        .then((r) => r as [Db | null, User | null])
        .catch((): [Db | null, User | null] => [null, null]);
      if (stopped) return;
      if (!db || !user) { setStatus({ kind: 'local', text: 'Saved on this device only' }); return; }
      const uid = await user.id();
      if (stopped) return;
      if (!uid) { setStatus({ kind: 'local', text: 'Saved on this device only (sign in to Claude to sync)' }); return; }
      let kv: KeyValue | null = null;
      try { kv = window.localStorage; } catch { /* storage blocked */ }
      const host: SyncHost = {
        getModels: () => live.current.models,
        getPlans: () => live.current.plans,
        setModels: (m) => { live.current = { ...live.current, models: m }; live.current.setModels(m); },
        setPlans: (p) => { live.current = { ...live.current, plans: p }; live.current.setPlans(p); },
        onStatus: (s) => { if (!stopped) setStatus(s); },
      };
      const s = new AccountSync(db.collection('data/users/' + uid), uid, host, kv);
      syncRef.current = s;
      await s.start();
    })();
    return () => { stopped = true; syncRef.current?.stop(); syncRef.current = null; };
  }, []);

  useEffect(() => {
    if (!syncRef.current) return;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void syncRef.current?.flush(), 1000);
  }, [opts.models, opts.plans]);

  return status;
}
