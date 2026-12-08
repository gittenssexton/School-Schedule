// Pure merge rules for syncing the model library and personal plans across a person's devices.
// No React, no network: account.ts moves documents; this file decides what wins. Unit tested.
//
// Layout in the person's private store (data/users/<id>/):
//   ssb_m_<modelId>  { model, updatedAt }   one document per model
//   ssb_meta         { deleted: { docId: ms } }   tombstones, so a stale device can't resurrect a model
//   ssb_personal     { plans, updatedAt }   personal lesson plans (never part of a model)
import type { Model, PersonalPlan } from '../engine/types';

export const MODEL_PREFIX = 'ssb_m_';
export const META_DOC = 'ssb_meta';
export const PLANS_DOC = 'ssb_personal';

/** Store document id for a model (path segments allow letters, digits and _ - . ~ : @ + only). */
export function docIdFor(modelId: string): string {
  return MODEL_PREFIX + modelId.replace(/[^A-Za-z0-9_\-.~:@+]/g, '_');
}

/** Milliseconds of a model's last edit (0 if unknown). */
export const stamp = (m: Model) => Date.parse(m.updatedAt) || 0;

/** Model content without its edit time: two copies that differ only in when they were saved are the same. */
export function bare(m: Model): string {
  const { updatedAt: _u, ...rest } = m;
  return JSON.stringify(rest);
}

/** Short, stable fingerprint (FNV-1a) so the device remembers what it last synced without a full copy. */
export function fingerprint(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36) + ':' + s.length.toString(36);
}
const fp = (m: Model) => fingerprint(bare(m));

/** What this device remembers between visits, per account. */
export interface SyncState {
  /** docId → fingerprint of the model as last written to / read from the store */
  synced: Record<string, string>;
  /** docId → ms when the model was deleted */
  tomb: Record<string, number>;
  /** personal plans as last synced (the base of the three-way merge) */
  plansBase: PersonalPlan[] | null;
}
export const emptyState = (): SyncState => ({ synced: {}, tomb: {}, plansBase: null });

export interface MergeOptions {
  /** first read after connecting (or the first ever on this device) */
  initial: boolean;
  /** an untouched built-in model (reference or demo), safe to replace without keeping a copy */
  isPristine: (m: Model) => boolean;
  newId: () => string;
  now: () => number;
}

/**
 * Fold one model from the store into the local list.
 * - New to this device: added (unless it was deleted here after that version was saved).
 * - Same content: just remembered as synced.
 * - First contact on this device with a different local copy: the store's copy wins, and unless the local
 *   one is an untouched built-in, it is kept as "<name> (from this device)" so no work is lost.
 * - Otherwise the newer edit wins; if this device is newer, the next flush pushes it.
 */
export function applyRemoteModel(models: Model[], docId: string, remote: Model, st: SyncState, o: MergeOptions): { models: Model[]; changed: boolean } {
  const i = models.findIndex((m) => docIdFor(m.id) === docId);
  if (i < 0) {
    const t = st.tomb[docId];
    if (t != null && stamp(remote) <= t) return { models, changed: false };
    st.synced[docId] = fp(remote);
    return { models: [...models, remote], changed: true };
  }
  const local = models[i];
  if (bare(local) === bare(remote)) {
    st.synced[docId] = fp(remote);
    return { models, changed: false };
  }
  const replace = (extra: Model[] = []) => {
    st.synced[docId] = fp(remote);
    const next = [...models];
    next[i] = remote;
    return { models: [...next, ...extra], changed: true };
  };
  if (o.initial && st.synced[docId] === undefined) {
    if (o.isPristine(local)) return replace();
    const copy: Model = { ...local, id: o.newId(), name: `${local.name} (from this device)`, updatedAt: new Date(o.now()).toISOString() };
    return replace([copy]);
  }
  if (stamp(remote) > stamp(local)) return replace();
  return { models, changed: false };
}

/** A model was deleted in the store (or a tombstone says so): drop it here unless it was edited after the deletion. */
export function applyRemoteDelete(models: Model[], docId: string, st: SyncState, deletedAt: number): { models: Model[]; changed: boolean } {
  st.tomb[docId] = Math.max(st.tomb[docId] ?? 0, deletedAt);
  const i = models.findIndex((m) => docIdFor(m.id) === docId);
  if (i < 0) { delete st.synced[docId]; return { models, changed: false }; }
  if (stamp(models[i]) > st.tomb[docId]) return { models, changed: false };
  delete st.synced[docId];
  return { models: models.filter((_, j) => j !== i), changed: true };
}

/** What the store is missing: models changed since last sync, and models deleted on this device. */
export function pendingWrites(models: Model[], st: SyncState): { puts: { docId: string; model: Model }[]; deletes: string[] } {
  const present = new Set<string>();
  const puts: { docId: string; model: Model }[] = [];
  for (const m of models) {
    const k = docIdFor(m.id);
    present.add(k);
    if (st.synced[k] !== fp(m)) puts.push({ docId: k, model: m });
  }
  const deletes = Object.keys(st.synced).filter((k) => !present.has(k));
  return { puts, deletes };
}

/** Record a confirmed write. */
export function markPut(st: SyncState, docId: string, m: Model) { st.synced[docId] = fp(m); }
export function markDeleted(st: SyncState, docId: string, at: number) { delete st.synced[docId]; st.tomb[docId] = at; }

// ---------- personal plans: three-way merge by plan id ----------
const same = (a?: PersonalPlan, b?: PersonalPlan) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Merge local and remote plan lists against the last synced base.
 * A plan changed (or deleted) on one side only takes that side's version; changed on both, the store's wins.
 * With no base yet (first sync on this device), plans from both sides are kept, the store winning on the same id.
 */
export function mergePlans(base: PersonalPlan[] | null, local: PersonalPlan[], remote: PersonalPlan[]): PersonalPlan[] {
  const B = new Map((base ?? []).map((p) => [p.id, p]));
  const L = new Map(local.map((p) => [p.id, p]));
  const R = new Map(remote.map((p) => [p.id, p]));
  const ids = [...new Set([...local.map((p) => p.id), ...remote.map((p) => p.id)])];
  const out: PersonalPlan[] = [];
  for (const id of ids) {
    const b = B.get(id), l = L.get(id), r = R.get(id);
    if (!base) { const v = r ?? l; if (v) out.push(v); continue; }
    const localChanged = !same(b, l), remoteChanged = !same(b, r);
    const v = remoteChanged ? r : localChanged ? l : r;
    if (v) out.push(v);
  }
  return out;
}
