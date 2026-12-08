import { useEffect, useState } from 'react';
import { useLibrary, usePersonalPlans } from './store';
import { useAccountSync } from '../sync/account';
import { DialogHost } from './host';
import { CanvasView, CompareView, TodayView } from './views/ScheduleViews';
import { ClassesView, SetupView } from './views/SetupViews';
import { LibraryView, PlannerView, ReportsView } from './views/OtherViews';
import { todayISO } from '../engine/time';
import { OverlayVisibility } from './Timeline';

const TABS = [
  ['canvas', 'Day builder'],
  ['today', 'Today'],
  ['compare', 'Compare grades'],
  ['classes', 'Classes & identity'],
  ['setup', 'Setup'],
  ['reports', 'Reports & print'],
  ['planner', 'My lesson planner'],
  ['library', 'Model library'],
] as const;
type Tab = (typeof TABS)[number][0];

function initialDate(model: { cycles: { anchorDate: string }[] }) {
  const t = todayISO();
  const a = model.cycles[0]?.anchorDate;
  // keep fixtures meaningful: if anchor is in the future (demo data), start on the anchor date
  return a && a > t ? a : t;
}

export default function App() {
  const L = useLibrary();
  const { plans, setPlans } = usePersonalPlans();
  // Inside claude.ai: keep models and personal plans in the person's private account storage (no-op elsewhere).
  const sync = useAccountSync({ models: L.lib.models, plans, setModels: L.setModelsFromSync, setPlans });
  const [tab, setTab] = useState<Tab>(() => {
    try { return (localStorage.getItem('ssb.tab') as Tab) || 'canvas'; } catch { return 'canvas'; }
  });
  const [date, setDate] = useState(() => initialDate(L.model));
  const [scale, setScale] = useState(1.6);
  const [overlaysOn, setOverlaysOn] = useState(() => {
    try { return localStorage.getItem('ssb.overlays') !== 'off'; } catch { return true; }
  });
  useEffect(() => { try { localStorage.setItem('ssb.overlays', overlaysOn ? 'on' : 'off'); } catch { /* ignore */ } }, [overlaysOn]);

  useEffect(() => { try { localStorage.setItem('ssb.tab', tab); } catch { /* ignore */ } }, [tab]);
  useEffect(() => { setDate(initialDate(L.model)); }, [L.model.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (['INPUT', 'TEXTAREA'].includes(tag)) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); L.undo(); }
      if ((e.ctrlKey || e.metaKey) && (e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey))) { e.preventDefault(); L.redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [L.undo, L.redo]); // eslint-disable-line react-hooks/exhaustive-deps

  const m = L.model;
  return (
    <div className="app">
      <header className="top no-print">
        <div className="brand">School Schedule Builder <span className="muted small">prototype</span></div>
        <label className="field inline model-pick"><span>Model</span>
          <select value={m.id} onChange={(e) => L.selectModel(e.target.value)}>
            {L.lib.models.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
          </select>
        </label>
        <button onClick={L.undo} disabled={!L.canUndo} title="Undo (Ctrl+Z)">↶ Undo</button>
        <button onClick={L.redo} disabled={!L.canRedo} title="Redo (Ctrl+Y)">↷ Redo</button>
        <label className="check overlay-toggle" title="Show breakfast, lunch-wave, recess and other overlay bands (edit them in Setup → Overlays)">
          <input type="checkbox" checked={overlaysOn} onChange={(e) => setOverlaysOn(e.target.checked)} /> Overlays ({(m.overlays ?? []).length})
        </label>
        {sync.kind === 'local' && !sync.text
          ? <span className={`save ${L.saved}`}>{L.saved === 'saved' ? 'Saved locally' : L.saved === 'saving' ? 'Saving…' : 'Save failed'}</span>
          : <span className={`save sync-${sync.kind}`} role="status" title="Models and personal plans sync through your private Claude account storage">{sync.text}</span>}
      </header>
      <nav className="tabs no-print" role="tablist">
        {TABS.map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{label}</button>
        ))}
      </nav>
      <OverlayVisibility.Provider value={overlaysOn}>
      <main key={m.id}>
        {tab === 'canvas' && <CanvasView model={m} update={L.update} scale={scale} setScale={setScale} />}
        {tab === 'today' && <TodayView model={m} update={L.update} date={date} setDate={setDate} scale={scale} setScale={setScale} />}
        {tab === 'compare' && <CompareView model={m} date={date} setDate={setDate} scale={scale} setScale={setScale} />}
        {tab === 'classes' && <ClassesView model={m} update={L.update} />}
        {tab === 'setup' && <SetupView model={m} update={L.update} />}
        {tab === 'reports' && <ReportsView model={m} date={date} setDate={setDate} scale={scale} setScale={setScale} />}
        {tab === 'planner' && <PlannerView model={m} plans={plans} setPlans={setPlans} date={date} setDate={setDate} />}
        {tab === 'library' && <LibraryView lib={L.lib} model={m} selectModel={L.selectModel} addModel={L.addModel} removeModel={L.removeModel} renameModel={L.renameModel} />}
      </main>
      </OverlayVisibility.Provider>
      <DialogHost />
    </div>
  );
}
