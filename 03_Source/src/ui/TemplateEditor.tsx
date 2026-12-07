import { useEffect, useMemo, useState } from 'react';
import type { BlockKind, DayTemplate, Model, Severity } from '../engine/types';
import { resolveTemplate } from '../engine/resolve';
import { teacherIssues } from '../engine/validate';
import * as E from '../engine/edit';
import { cycleDayLabel } from '../engine/cycles';
import { Timeline, type TimelineColumn } from './Timeline';
import { Inspector, TimeField } from './Inspector';
import { IssueList, ScaleControl, StatusPill } from './common';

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
}

export function TemplateEditor({ model, template: t, onChange, cycleDays, date, header, scale, setScale }: Props) {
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

  const block = t.blocks.find((b) => b.id === selected) ?? null;
  const rblock = resolved.blocks.find((b) => b.id === selected);

  // keyboard alternatives to drag
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement).tagName;
      if (['INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) return;
      if (!selected) return;
      const idx = t.blocks.findIndex((b) => b.id === selected);
      if (idx < 0) return;
      const b = t.blocks[idx];
      const step = e.shiftKey ? 1 : 5;
      if (e.altKey && e.key === 'ArrowUp') { e.preventDefault(); onChange(E.moveBlock(t, selected, idx - 1)); }
      else if (e.altKey && e.key === 'ArrowDown') { e.preventDefault(); onChange(E.moveBlock(t, selected, idx + 1)); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); setSelected(t.blocks[Math.max(0, idx - 1)].id); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); setSelected(t.blocks[Math.min(t.blocks.length - 1, idx + 1)].id); }
      else if (e.key === '+' || e.key === '=') { e.preventDefault(); onChange(E.resizeBlock(t, selected, b.duration + step)); }
      else if (e.key === '-' || e.key === '_') { e.preventDefault(); onChange(E.resizeBlock(t, selected, Math.max(0, b.duration - step))); }
      else if (e.key === 'Delete') { e.preventDefault(); onChange(E.removeBlock(t, selected)); setSelected(null); }
      else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd') { e.preventDefault(); onChange(E.duplicateBlock(t, selected)); }
      else if (e.key.toLowerCase() === 'l' && !e.ctrlKey) {
        onChange(b.locked ? E.unlockBlock(t, selected) : E.lockBlock(t, selected, model.settings.defaultPassing));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selected, t, onChange, model.settings.defaultPassing]);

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
            selected={selected ? { col: columns[0].key, blockId: selected } : null}
            onSelect={(_, id) => setSelected(id)}
            onResizeCommit={(_, id, d) => onChange(E.resizeBlock(t, id, d))}
            onMoveCommit={(_, id, to) => onChange(E.moveBlock(t, id, to))}
            severityByBlock={sev}
            colWidth={columns.length > 3 ? 150 : 230}
          />
        </div>
        <p className="muted small help">
          Click a block to edit it. Drag the bottom edge to resize (5-min steps, Shift = 1 min), drag the body to reorder.
          Keyboard: ↑/↓ select · Alt+↑/↓ reorder · +/− resize (Shift = 1 min) · L lock · Ctrl+D duplicate · Del delete · Ctrl+Z/Ctrl+Y undo/redo.
        </p>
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
