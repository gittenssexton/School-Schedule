import { useEffect, useMemo, useState } from 'react';
import type { BlockKind, DayTemplate, Model, Severity } from '../engine/types';
import { resolveTemplate } from '../engine/resolve';
import { teacherIssues } from '../engine/validate';
import * as E from '../engine/edit';
import { cycleDayLabel } from '../engine/cycles';
import { Timeline, type TimelineColumn } from './Timeline';
import { Inspector, TimeField } from './Inspector';
import { IssueList, Modal, ScaleControl, StatusPill } from './common';

const QUICK: { label: string; kind: BlockKind; dur: number }[] = [
  { label: 'Class', kind: 'class', dur: 50 },
  { label: 'Homeroom', kind: 'homeroom', dur: 15 },
  { label: 'Lunch', kind: 'lunch', dur: 30 },
  { label: 'Prep', kind: 'prep', dur: 45 },
  { label: 'WIN', kind: 'win', dur: 30 },
  { label: 'Recess', kind: 'recess', dur: 20 },
  { label: 'Specials', kind: 'special', dur: 45 },
  { label: 'Meeting', kind: 'meeting', dur: 30 },
  { label: 'Passing', kind: 'passing', dur: 5 },
  { label: 'Dismissal', kind: 'dismissal', dur: 0 },
  { label: 'Custom', kind: 'custom', dur: 30 },
];

interface Props {
  model: Model;
  template: DayTemplate;
  onChange: (t: DayTemplate) => void;
  /** fixed cycle positions (e.g. Today view); if absent the user picks a preview day */
  cycleDays?: Record<string, number | null>;
  date?: string;
  header?: React.ReactNode;
  scale: number;
  setScale: (n: number) => void;
  /** Model-wide edits (cycle-wide class swaps, class renames). Without it, Full-cycle drags reorder slots only. */
  onModelChange?: (f: (m: Model) => Model) => void;
}

const AUTO_RENAME_KEY = 'ssb.swapAutoRename';
const readAutoRename = () => { try { return localStorage.getItem(AUTO_RENAME_KEY) === '1'; } catch { return false; } };

export function TemplateEditor({ model, template: t, onChange, cycleDays, date, header, scale, setScale, onModelChange }: Props) {
  const usedCycleIds = useMemo(() => {
    const s = new Set<string>();
    if (t.selector.kind === 'cycleDays') s.add(t.selector.cycleId);
    for (const b of t.blocks) {
      if (b.content.mode === 'rotation') s.add(b.content.cycleId);
      for (const c of b.children) if (c.offsetRotation) s.add(c.offsetRotation.cycleId);
    }
    return model.cycles.filter((c) => s.has(c.id));
  }, [t, model.cycles]);
  const mainCycle = usedCycleIds[0];

  const [previewDay, setPreviewDay] = useState<Record<string, number>>({});
  const [view, setView] = useState<'day' | 'cycle'>('day');
  const [selected, setSelected] = useState<string | null>(null);
  // Column the selection was made in (Full-cycle view shows one column per cycle day).
  const [selCol, setSelCol] = useState<string | null>(null);

  const daysFor = (overrideMain?: number): Record<string, number | null> => {
    if (cycleDays) return cycleDays;
    const out: Record<string, number | null> = {};
    for (const c of model.cycles) out[c.id] = previewDay[c.id] ?? (t.selector.kind === 'cycleDays' && t.selector.cycleId === c.id ? t.selector.days[0] : 1);
    if (overrideMain != null && mainCycle) out[mainCycle.id] = overrideMain;
    return out;
  };

  const resolved = resolveTemplate(model, t, daysFor(), { date });
  const allIssues = [...resolved.issues, ...teacherIssues(model, resolved)];
  const sev: Record<string, Severity> = {};
  for (const i of allIssues) if (i.blockId && (!sev[i.blockId] || i.severity === 'error')) sev[i.blockId] = i.severity;

  const columns: TimelineColumn[] = [];
  if (view === 'cycle' && mainCycle && !cycleDays) {
    const days = t.selector.kind === 'cycleDays' && t.selector.cycleId === mainCycle.id ? t.selector.days : Array.from({ length: mainCycle.length }, (_, i) => i + 1);
    for (const d of days) {
      columns.push({ key: `d${d}`, title: cycleDayLabel(mainCycle, d), day: resolveTemplate(model, t, daysFor(d)), editable: true });
    }
  } else {
    columns.push({ key: 'main', title: t.name, subtitle: date ?? 'template preview', day: resolved, editable: true });
  }

  const activeCol = columns.find((c) => c.key === selCol) ?? columns[0];
  const block = t.blocks.find((b) => b.id === selected) ?? null;
  const rblock = activeCol.day?.blocks.find((b) => b.id === selected) ?? resolved.blocks.find((b) => b.id === selected);

  const [editing, setEditing] = useState<{ col: string; blockId: string; field: 'label' | 'time' } | null>(null);
  const [toast, setToast] = useState<{ text: string; err?: boolean } | null>(null);
  // Full-cycle drag behavior: trade two classes on every day (default), or move the time slot itself.
  const [dragMode, setDragMode] = useState<'swap' | 'reorder'>('swap');
  const swapOn = view === 'cycle' && columns.length > 1 && !!onModelChange && dragMode === 'swap';
  const [autoRename, setAutoRename] = useState(readAutoRename);
  const [renameOffer, setRenameOffer] = useState<{ a: string; b: string; nameA: string; nameB: string } | null>(null);
  const className = (id: string) => model.classes.find((c) => c.id === id)?.name ?? id;

  /** Drop block `id` on block `targetId` in column `colKey`: their classes trade places on every day of the cycle. */
  const swapAcrossCycle = (colKey: string, id: string, targetId: string) => {
    if (!onModelChange) return;
    const day = columns.find((c) => c.key === colKey)?.day;
    const ra = day?.blocks.find((b) => b.id === id), rb = day?.blocks.find((b) => b.id === targetId);
    const ca = t.blocks.find((b) => b.id === id)?.content, cb = t.blocks.find((b) => b.id === targetId)?.content;
    if (!ra || !rb || !ca || !cb) return;
    const fixedOne = ca.mode !== 'rotation' ? ra : cb.mode !== 'rotation' ? rb : null;
    if (fixedOne) {
      setToast({ err: true, text: `"${fixedOne.label}" is the same every day, so it can't trade places across the cycle. Switch Drag to "Move time slots" to move the slot itself.` });
      return;
    }
    if (ca.mode !== 'rotation' || cb.mode !== 'rotation') return;
    if (ca.cycleId !== cb.cycleId) { setToast({ err: true, text: 'These two blocks follow different rotations, so they can\'t be swapped.' }); return; }
    if (!ra.classId || !rb.classId) { setToast({ err: true, text: 'One of these slots is empty on this day. Pick two slots that both have a class.' }); return; }
    const a = ra.classId, b = rb.classId;
    if (a === b) return;
    const cyc = model.cycles.find((c) => c.id === ca.cycleId);
    const nameA = className(a), nameB = className(b);
    setRenameOffer(null);
    if (autoRename) {
      // one model update = one undo step for swap + rename
      onModelChange((m) => E.swapClassNames(E.swapClassesInCycle(m, t.groupId, ca.cycleId, a, b).model, a, b));
      setToast({ text: `Swapped on every day of ${cyc?.name ?? 'the cycle'} and renamed: "${nameA}" ↔ "${nameB}". Ctrl+Z to undo.` });
    } else {
      onModelChange((m) => E.swapClassesInCycle(m, t.groupId, ca.cycleId, a, b).model);
      setRenameOffer({ a, b, nameA, nameB });
      setToast({ text: `Swapped ${nameA} and ${nameB} on every day of ${cyc?.name ?? 'the cycle'}. Ctrl+Z to undo.` });
    }
  };
  const applyRename = (always: boolean) => {
    if (!renameOffer || !onModelChange) return;
    const { a, b } = renameOffer;
    onModelChange((m) => E.swapClassNames(m, a, b));
    if (always) { setAutoRename(true); try { localStorage.setItem(AUTO_RENAME_KEY, '1'); } catch { /* per-device preference only */ } }
    setRenameOffer(null);
  };
  const [help, setHelp] = useState(false);
  useEffect(() => {
    if (!toast) return;
    const h = window.setTimeout(() => setToast(null), 5000);
    return () => window.clearTimeout(h);
  }, [toast]);

  const applyTimes = (id: string, start: number, end: number) => {
    const r = E.setBlockTimes(t, id, start, end, model.settings.defaultPassing);
    if (r.error) setToast({ text: r.error, err: true });
    else onChange(r.template);
  };
  const deleteSelected = (id: string, idx: number) => {
    const label = t.blocks[idx].label;
    onChange(E.removeBlock(t, id));
    const next = t.blocks[idx + 1] ?? t.blocks[idx - 1];
    setSelected(next && next.id !== id ? next.id : null);
    setToast({ text: `Deleted "${label}". Ctrl+Z to undo.` });
  };

  // Keyboard commands (alternatives to mouse and drag). Ignored while typing in a field.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(el.tagName) || el.isContentEditable) return;
      if (e.key === '?' ) { e.preventDefault(); setHelp((h) => !h); return; }
      if (e.key === 'Escape') { if (help) setHelp(false); else setSelected(null); return; }
      if (!t.blocks.length) return;
      if (!selected) {
        if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) {
          e.preventDefault();
          setSelected((e.key === 'ArrowUp' || e.key === 'End' ? t.blocks[t.blocks.length - 1] : t.blocks[0]).id);
        }
        return;
      }
      const idx = t.blocks.findIndex((b) => b.id === selected);
      if (idx < 0) return;
      const b = t.blocks[idx];
      const step = e.shiftKey ? 1 : 5;
      const k = e.key;
      const col = activeCol.key;
      if (swapOn && e.altKey && e.shiftKey && (k === 'ArrowUp' || k === 'ArrowDown')) {
        e.preventDefault();
        const blocks = activeCol.day?.blocks ?? [];
        const bi = blocks.findIndex((x) => x.id === selected);
        const nb = blocks[bi + (k === 'ArrowUp' ? -1 : 1)];
        if (nb) swapAcrossCycle(col, selected, nb.id);
        return;
      }
      if (e.altKey && k === 'ArrowUp') { e.preventDefault(); onChange(E.moveBlock(t, selected, idx - 1)); }
      else if (e.altKey && k === 'ArrowDown') { e.preventDefault(); onChange(E.moveBlock(t, selected, idx + 1)); }
      else if (k === 'ArrowUp') { e.preventDefault(); setSelected(t.blocks[Math.max(0, idx - 1)].id); }
      else if (k === 'ArrowDown') { e.preventDefault(); setSelected(t.blocks[Math.min(t.blocks.length - 1, idx + 1)].id); }
      else if ((k === 'ArrowLeft' || k === 'ArrowRight') && !e.altKey && columns.length > 1) {
        e.preventDefault();
        const ci = columns.findIndex((c) => c.key === col);
        setSelCol(columns[Math.max(0, Math.min(columns.length - 1, ci + (k === 'ArrowLeft' ? -1 : 1)))].key);
      }
      else if (k === 'Home') { e.preventDefault(); setSelected(t.blocks[0].id); }
      else if (k === 'End') { e.preventDefault(); setSelected(t.blocks[t.blocks.length - 1].id); }
      else if (k === 'Enter' || k === 'F2') { e.preventDefault(); setEditing({ col, blockId: selected, field: 'label' }); }
      else if (k.toLowerCase() === 't' && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); setEditing({ col, blockId: selected, field: 'time' }); }
      else if (k === '+' || k === '=') { e.preventDefault(); onChange(E.resizeBlock(t, selected, b.duration + step)); }
      else if (k === '-' || k === '_') { e.preventDefault(); onChange(E.resizeBlock(t, selected, Math.max(0, b.duration - step))); }
      else if (k === ']' || k === '}' || (e.altKey && k === 'ArrowRight')) {
        e.preventDefault();
        const r = E.nudgeBlock(t, selected, step, model.settings.defaultPassing);
        if (r.error) setToast({ text: r.error, err: true }); else onChange(r.template);
      }
      else if (k === '[' || k === '{' || (e.altKey && k === 'ArrowLeft')) {
        e.preventDefault();
        const r = E.nudgeBlock(t, selected, -step, model.settings.defaultPassing);
        if (r.error) setToast({ text: r.error, err: true }); else onChange(r.template);
      }
      else if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); deleteSelected(selected, idx); }
      else if ((e.ctrlKey || e.metaKey) && k.toLowerCase() === 'd') { e.preventDefault(); onChange(E.duplicateBlock(t, selected)); }
      else if (k.toLowerCase() === 'l' && !e.ctrlKey && !e.metaKey) {
        onChange(b.locked ? E.unlockBlock(t, selected) : E.lockBlock(t, selected, model.settings.defaultPassing));
        setToast({ text: b.locked ? `Unlocked "${b.label}"` : `Locked "${b.label}" at its current start` });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const insertAt = (kind: BlockKind, label: string, dur: number) => {
    const idx = selected ? t.blocks.findIndex((b) => b.id === selected) + 1 : t.blocks.length;
    const nb = E.newBlock(label, kind, dur);
    onChange(E.insertBlock(t, nb, idx));
    setSelected(nb.id);
  };

  return (
    <div className="editor">
      <div className="editor-main">
        <div className="toolbar">
          {header}
          <StatusPill issues={allIssues} />
          <ScaleControl scale={scale} setScale={setScale} />
          {!cycleDays && mainCycle && (
            <div className="seg">
              <button className={view === 'day' ? 'on' : ''} onClick={() => setView('day')}>Day</button>
              <button className={view === 'cycle' ? 'on' : ''} onClick={() => setView('cycle')}>Full cycle</button>
            </div>
          )}
          {view === 'cycle' && columns.length > 1 && onModelChange && (
            <div className="seg" role="group" aria-label="What dragging a block does">
              <span className="muted small" style={{ padding: '0 6px' }}>Drag:</span>
              <button className={dragMode === 'swap' ? 'on' : ''} onClick={() => setDragMode('swap')} title="Drop a class on another class: they trade places on every day of the cycle">Swap classes</button>
              <button className={dragMode === 'reorder' ? 'on' : ''} onClick={() => setDragMode('reorder')} title="Move the time slot itself up or down">Move time slots</button>
            </div>
          )}
          {!cycleDays && view === 'day' && usedCycleIds.map((c) => (
            <label key={c.id} className="field inline"><span>{c.name}</span>
              <select value={daysFor()[c.id] ?? 1} onChange={(e) => setPreviewDay({ ...previewDay, [c.id]: Number(e.target.value) })}>
                {Array.from({ length: c.length }, (_, i) => <option key={i} value={i + 1}>{cycleDayLabel(c, i + 1)}</option>)}
              </select>
            </label>
          ))}
        </div>
        <div className="toolbar quick">
          <span className="muted small">Quick add{selected ? ' after selection' : ''}:</span>
          {QUICK.map((q) => <button key={q.label} className="small" onClick={() => insertAt(q.kind, q.label, q.dur)}>+ {q.label}</button>)}
        </div>
        <div className="canvas-wrap">
          <Timeline model={model} columns={columns} scale={scale}
            selected={selected ? { col: activeCol.key, blockId: selected } : null}
            onSelect={(col, id) => { setSelected(id); if (id) setSelCol(col); }}
            onResizeCommit={(_, id, d) => onChange(E.resizeBlock(t, id, d))}
            onMoveCommit={(_, id, to) => onChange(E.moveBlock(t, id, to))}
            swapMode={swapOn}
            onSwapCommit={swapAcrossCycle}
            editing={editing}
            onStartEdit={(col, id, field) => { setSelected(id); setSelCol(col); setEditing({ col, blockId: id, field }); }}
            onRename={(_, id, label) => onChange(E.updateBlock(t, id, { label }))}
            onSetTimes={(_, id, s, e) => applyTimes(id, s, e)}
            onEndEdit={() => setEditing(null)}
            severityByBlock={sev}
            colWidth={columns.length > 3 ? 150 : 230}
          />
        </div>
        <p className="muted small help">
          Click a block to select it, double-click its name to rename or its times to retype them. Drag the bottom edge to resize, drag the body to reorder.
          {swapOn && <> In Full cycle, drop a class on another class to swap them on every day (<kbd>Alt</kbd><kbd>Shift</kbd><kbd>↑</kbd><kbd>↓</kbd> from the keyboard).</>}
          Keyboard: <kbd>↑</kbd><kbd>↓</kbd> select · <kbd>F2</kbd>/<kbd>Enter</kbd> rename · <kbd>T</kbd> type times · <kbd>+</kbd><kbd>−</kbd> end time ·
          <kbd>[</kbd><kbd>]</kbd> move start · <kbd>Del</kbd> delete · <kbd>?</kbd> all shortcuts{' '}
          <button className="link" onClick={() => setHelp(true)}>show all</button>
        </p>
        {renameOffer && (
          <div className="swap-bar" role="status">
            <span>Rename to match the new order? <b>{renameOffer.nameA}</b> → "{renameOffer.nameB}" and <b>{renameOffer.nameB}</b> → "{renameOffer.nameA}". Names change everywhere; each class keeps its colors and teacher.</span>
            <button className="small primary" onClick={() => applyRename(false)}>Rename</button>
            <button className="small" onClick={() => applyRename(true)}>Always rename</button>
            <button className="small" onClick={() => setRenameOffer(null)}>Keep names</button>
          </div>
        )}
        {view === 'cycle' && autoRename && onModelChange && (
          <p className="muted small">Swaps rename classes automatically. <button className="link" onClick={() => { setAutoRename(false); try { localStorage.removeItem(AUTO_RENAME_KEY); } catch { /* ignore */ } }}>Ask me instead</button></p>
        )}
        {toast && <div className={`toast ${toast.err ? 'err' : ''}`} role="status">{toast.text}</div>}
        {help && <ShortcutHelp onClose={() => setHelp(false)} />}
      </div>
      <aside className="editor-side">
        {block ? (
          <Inspector model={model} template={t} block={block} resolved={rblock}
            issues={allIssues.filter((i) => i.blockId === block.id)} onChange={onChange} onSelect={setSelected} />
        ) : (
          <div className="inspector">
            <h3>Day properties</h3>
            <label className="field"><span>Template name</span><input value={t.name} onChange={(e) => onChange({ ...t, name: e.target.value })} /></label>
            <div className="grid2">
              <TimeField label="Day starts" value={t.dayStart} onChange={(v) => onChange({ ...t, dayStart: v })} />
              <label className="field"><span>Hard stop</span>
                <span className="field-row">
                  <input type="time" value={t.dayEnd != null ? `${String(Math.floor(t.dayEnd / 60)).padStart(2, '0')}:${String(t.dayEnd % 60).padStart(2, '0')}` : ''}
                    onChange={(e) => { const [h, m] = e.target.value.split(':').map(Number); onChange({ ...t, dayEnd: e.target.value ? h * 60 + m : undefined }); }} />
                  {t.dayEnd != null && <button className="small" onClick={() => onChange({ ...t, dayEnd: undefined })}>clear</button>}
                </span>
              </label>
            </div>
            <p className="small">Default passing time: <b>{model.settings.defaultPassing} min</b> <span className="muted">(model-wide; change it in Setup, or per block in the inspector)</span></p>
            <p className="muted small">Select a block on the canvas to edit times, rotation, lunches and locks.</p>
            <IssueList model={model} issues={allIssues} title="Conflicts in this day" onPick={(i) => i.blockId && setSelected(i.blockId)} />
          </div>
        )}
      </aside>
    </div>
  );
}

const SHORTCUTS: [string[], string][] = [
  [['↑', '↓'], 'Select previous / next block (Home / End = first / last)'],
  [['Tab'], 'Move focus between blocks (selects them)'],
  [['←', '→'], 'Full-cycle view: move the selection to the previous / next cycle day'],
  [['F2'], 'Rename the selected block (also Enter, or double-click its name)'],
  [['T'], 'Type new start and end times (or double-click the times on the block)'],
  [['+', '−'], 'Make the block 5 min longer / shorter — later blocks move with it'],
  [['[', ']'], 'Move the block 5 min earlier / later, keeping its length (also Alt + ← / →)'],
  [['Shift'], 'Hold with + − [ ] for 1-minute steps'],
  [['Alt', '↑ / ↓'], 'Move the block up / down in the order'],
  [['Alt', 'Shift', '↑ / ↓'], 'Full-cycle view: swap the selected class with the one above / below on every day of the cycle'],
  [['L'], 'Lock / unlock the start time (hard anchor)'],
  [['Ctrl', 'D'], 'Duplicate the block'],
  [['Del'], 'Delete the block (also Backspace); Ctrl+Z brings it back'],
  [['Ctrl', 'Z'], 'Undo  ·  Ctrl+Y redo'],
  [['Esc'], 'Cancel editing / clear selection'],
  [['?'], 'Show or hide this list'],
];

function ShortcutHelp({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="Keyboard shortcuts — Day builder" onClose={onClose}>
      <div className="kbd-help">
        <table>
          <tbody>
            {SHORTCUTS.map(([keys, what]) => (
              <tr key={what}><td>{keys.map((k) => <kbd key={k}>{k}</kbd>)}</td><td>{what}</td></tr>
            ))}
          </tbody>
        </table>
        <p className="muted small">Typed times use school-style clock times: "9:10", "1:20" (afternoon). "13:20" and "1:20 pm" also work.
          A block can't be moved to start before the previous one ends — shorten that block first, or lock this one.</p>
      </div>
    </Modal>
  );
}
