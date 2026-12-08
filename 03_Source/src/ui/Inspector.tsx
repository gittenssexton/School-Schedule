import { useState } from 'react';
import { notify } from './host';
import type { BlockContent, BlockKind, DayTemplate, EmbeddedActivity, Model, ResolvedBlock, TemplateBlock, ValidationIssue } from '../engine/types';
import { BLOCK_KINDS } from '../engine/types';
import { fmt24, fmtRange, parseTime } from '../engine/time';
import * as E from '../engine/edit';
import { IssueList } from './common';

interface Props {
  model: Model;
  template: DayTemplate;
  block: TemplateBlock;
  resolved?: ResolvedBlock;
  issues: ValidationIssue[];
  onChange: (t: DayTemplate) => void;
  onSelect: (id: string | null) => void;
}

export function NumberField({ label, value, onChange, min = 0, step = 1, suffix, placeholder, id }: {
  label: string; value: number | undefined; onChange: (v: number | undefined) => void; min?: number; step?: number; suffix?: string; placeholder?: string; id?: string;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      <span className="field-row">
        <input id={id} type="number" min={min} step={step} value={value ?? ''} placeholder={placeholder}
          onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))} />
        {suffix && <span className="muted">{suffix}</span>}
      </span>
    </label>
  );
}

export function TimeField({ label, value, onChange }: { label: string; value: number | undefined; onChange: (v: number) => void }) {
  return (
    <label className="field">
      <span>{label}</span>
      <input type="time" value={value != null ? fmt24(value) : ''} onChange={(e) => { const v = parseTime(e.target.value); if (v != null) onChange(v); }} />
    </label>
  );
}

export function ClassSelect({ model, value, onChange, allowNone = true, noneLabel = '— none —' }: {
  model: Model; value: string | null | undefined; onChange: (v: string | null) => void; allowNone?: boolean; noneLabel?: string;
}) {
  return (
    <select value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      {allowNone && <option value="">{noneLabel}</option>}
      {model.classes.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
    </select>
  );
}

export function Inspector({ model, template: t, block: b, resolved: r, issues, onChange, onSelect }: Props) {
  const idx = t.blocks.findIndex((x) => x.id === b.id);
  const set = (patch: Partial<TemplateBlock>) => onChange(E.updateBlock(t, b.id, patch));
  const setContent = (c: BlockContent) => set({ content: c });
  const cycle = b.content.mode === 'rotation' ? model.cycles.find((c) => c.id === (b.content as { cycleId: string }).cycleId) : undefined;
  const [timeErr, setTimeErr] = useState('');
  const setTimes = (start: number, end: number) => {
    const r = E.setBlockTimes(t, b.id, start, end, model.settings.defaultPassing);
    setTimeErr(r.error ?? '');
    if (!r.error) onChange(r.template);
  };

  return (
    <div className="inspector" aria-label="Block properties">
      <div className="insp-head">
        <h3>{b.label || 'Block'}</h3>
        {r && <div className="muted">{fmtRange(r.start, r.end)} · {r.end - r.start} min{r.netMinutes !== r.end - r.start ? ` · ${r.netMinutes} min net instruction` : ''}</div>}
      </div>

      <div className="btn-row">
        <button onClick={() => onChange(E.moveBlock(t, b.id, idx - 1))} disabled={idx <= 0} title="Move earlier (Alt+↑)">↑ Earlier</button>
        <button onClick={() => onChange(E.moveBlock(t, b.id, idx + 1))} disabled={idx >= t.blocks.length - 1} title="Move later (Alt+↓)">↓ Later</button>
        <button onClick={() => onChange(E.duplicateBlock(t, b.id))} title="Duplicate (Ctrl+D)">Duplicate</button>
        <button onClick={() => onChange(E.splitBlock(t, b.id, Math.floor(b.duration / 2)))} disabled={b.duration < 2}>Split</button>
        <button className="danger" onClick={() => { onChange(E.removeBlock(t, b.id)); onSelect(null); }} title="Delete (Del)">Delete</button>
      </div>

      <div className="grid2">
        <label className="field"><span>Label</span><input value={b.label} onChange={(e) => set({ label: e.target.value })} /></label>
        <label className="field"><span>Type</span>
          <select value={b.kind} onChange={(e) => set({ kind: e.target.value as BlockKind })}>
            {BLOCK_KINDS.map((k) => <option key={k} value={k}>{k}</option>)}
          </select>
        </label>
        {r && <TimeField label="Starts" value={r.start} onChange={(v) => setTimes(v, v + (r.end - r.start))} />}
        {r && <TimeField label="Ends" value={r.end} onChange={(v) => setTimes(r.start, v)} />}
        <NumberField label="Duration" suffix="min" value={b.duration} onChange={(v) => onChange(E.resizeBlock(t, b.id, v ?? 0))} id="dur-input" />
        <label className="field">
          <span>Passing before</span>
          <span className="field-row">
            <input type="number" min={0} value={b.passingBefore ?? ''} placeholder={`default ${model.settings.defaultPassing}`}
              disabled={idx === 0}
              onChange={(e) => onChange(E.setPassing(t, b.id, e.target.value === '' ? undefined : Number(e.target.value)))} />
            <span className="muted">min</span>
          </span>
        </label>
      </div>

      {timeErr && <p className="bad small">{timeErr}</p>}

      <fieldset>
        <legend>Hard anchor</legend>
        <label className="check">
          <input type="checkbox" checked={!!b.locked}
            onChange={(e) => onChange(e.target.checked ? E.lockBlock(t, b.id, model.settings.defaultPassing) : E.unlockBlock(t, b.id))} />
          Lock start time (other blocks never compress to fit)
        </label>
        {b.locked && <TimeField label="Locked start" value={b.anchorStart} onChange={(v) => set({ anchorStart: v })} />}
      </fieldset>

      <fieldset>
        <legend>What meets here</legend>
        <div className="seg">
          {(['none', 'fixed', 'rotation'] as const).map((m) => (
            <button key={m} className={b.content.mode === m ? 'on' : ''}
              onClick={() => {
                if (m === 'none') setContent({ mode: 'none' });
                else if (m === 'fixed') setContent({ mode: 'fixed', classId: model.classes[0]?.id ?? '' });
                else {
                  const cy = model.cycles[0];
                  if (!cy) { void notify('Create a rotation cycle in Setup first.'); return; }
                  setContent({ mode: 'rotation', cycleId: cy.id, sequence: Array.from({ length: cy.length }, () => ({ classId: null })) });
                }
              }}>{m === 'none' ? 'Label only' : m === 'fixed' ? 'Same class every day' : 'Rotates'}</button>
          ))}
        </div>
        {b.content.mode === 'fixed' && (
          <label className="field"><span>Class</span>
            <ClassSelect model={model} value={b.content.classId} allowNone={false} onChange={(v) => setContent({ mode: 'fixed', classId: v ?? '' })} />
          </label>
        )}
        {b.content.mode === 'rotation' && (
          <RotationEditor model={model} content={b.content} slotIndex={idx} onChange={setContent} cycleName={cycle?.name} />
        )}
      </fieldset>

      <fieldset>
        <legend>Nested activities (lunch, interruptions)</legend>
        {b.children.length === 0 && <p className="muted small">None. Add a lunch to split this block without breaking it into separate periods.</p>}
        {b.children.map((c) => (
          <ChildEditor key={c.id} model={model} c={c} parentDuration={b.duration}
            onChange={(patch) => onChange(E.updateEmbedded(t, b.id, c.id, patch))}
            onRemove={() => onChange(E.removeEmbedded(t, b.id, c.id))} />
        ))}
        <div className="btn-row">
          <button onClick={() => onChange(E.addEmbedded(t, b.id, { label: 'Lunch', kind: 'lunch', offset: 0, duration: Math.min(model.settings.defaultLunchMinutes, b.duration) }))}>+ Lunch</button>
          <button onClick={() => {
            const n = b.children.filter((c) => c.kind === 'lunch').length;
            const d = model.settings.defaultLunchMinutes;
            onChange(E.addEmbedded(t, b.id, { label: `Lunch ${n + 1}`, kind: 'lunch', offset: n * d, duration: d, audience: `Lunch ${n + 1}` }));
          }}>+ Staggered lunch group</button>
          <button onClick={() => onChange(E.addEmbedded(t, b.id, { label: 'Activity', kind: 'meeting', offset: 0, duration: 10 }))}>+ Other</button>
        </div>
        {r && Object.keys(r.netByAudience).length > 0 && b.children.length > 0 && (
          <table className="mini">
            <thead><tr><th>Audience</th><th>Net instruction</th><th>Segments</th></tr></thead>
            <tbody>
              {Object.entries(r.netByAudience).map(([a, n]) => (
                <tr key={a}><td>{a || 'Everyone'}</td><td>{n} min</td><td>{r.segmentsByAudience[a].map(([s, e]) => fmtRange(s, e)).join(', ') || '—'}</td></tr>
              ))}
            </tbody>
          </table>
        )}
      </fieldset>

      <label className="field"><span>Note</span><input value={b.note ?? ''} onChange={(e) => set({ note: e.target.value || undefined })} /></label>

      {issues.length > 0 && <IssueList model={model} issues={issues} title="Warnings for this block" />}
    </div>
  );
}

function RotationEditor({ model, content, slotIndex, onChange, cycleName }: {
  model: Model; content: Extract<BlockContent, { mode: 'rotation' }>; slotIndex: number; onChange: (c: BlockContent) => void; cycleName?: string;
}) {
  const cy = model.cycles.find((c) => c.id === content.cycleId);
  const len = cy?.length ?? content.sequence.length;
  const seq = Array.from({ length: len }, (_, i) => content.sequence[i] ?? { classId: null });
  const academic = model.classes.filter((c) => c.kind === 'class' || c.kind === 'special');
  return (
    <div>
      <label className="field"><span>Cycle</span>
        <select value={content.cycleId} onChange={(e) => {
          const c = model.cycles.find((x) => x.id === e.target.value)!;
          onChange({ ...content, cycleId: c.id, sequence: Array.from({ length: c.length }, (_, i) => content.sequence[i] ?? { classId: null }) });
        }}>
          {model.cycles.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.length} days)</option>)}
        </select>
      </label>
      <table className="mini rot">
        <thead><tr><th>{cycleName ?? 'Day'}</th><th>Class</th><th>Note</th></tr></thead>
        <tbody>
          {seq.map((e, i) => (
            <tr key={i}>
              <td>{cy?.dayLabels?.[i] ?? `Day ${i + 1}`}</td>
              <td><ClassSelect model={model} value={e.classId} noneLabel="— dropped —"
                onChange={(v) => onChange({ ...content, sequence: seq.map((x, j) => (j === i ? { ...x, classId: v } : x)) })} /></td>
              <td><input value={e.note ?? ''} placeholder="optional"
                onChange={(ev) => onChange({ ...content, sequence: seq.map((x, j) => (j === i ? { ...x, note: ev.target.value || undefined } : x)) })} /></td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="btn-row">
        <button title="Fill with the classic drop rotation: each day this slot shows the next class"
          onClick={() => onChange({ ...content, sequence: E.shiftedSequence(academic.map((c) => c.id), slotIndex, len) })}>
          Fill drop rotation
        </button>
        <button onClick={() => onChange({ ...content, sequence: seq.map(() => ({ classId: null })) })}>Clear</button>
      </div>
    </div>
  );
}

function ChildEditor({ model, c, parentDuration, onChange, onRemove }: {
  model: Model; c: EmbeddedActivity; parentDuration: number; onChange: (p: Partial<EmbeddedActivity>) => void; onRemove: () => void;
}) {
  const rotCycle = c.offsetRotation ? model.cycles.find((x) => x.id === c.offsetRotation!.cycleId) : undefined;
  return (
    <div className="child-ed">
      <div className="grid3">
        <label className="field"><span>Label</span><input value={c.label} onChange={(e) => onChange({ label: e.target.value })} /></label>
        <label className="field"><span>Type</span>
          <select value={c.kind} onChange={(e) => onChange({ kind: e.target.value as BlockKind })}>
            {BLOCK_KINDS.map((k) => <option key={k}>{k}</option>)}
          </select>
        </label>
        <label className="field"><span>Audience</span><input value={c.audience ?? ''} placeholder="everyone" onChange={(e) => onChange({ audience: e.target.value || undefined })} /></label>
        <NumberField label="Starts after" suffix="min" value={c.offset} onChange={(v) => onChange({ offset: Math.max(0, Math.min(parentDuration, v ?? 0)) })} />
        <NumberField label="Duration" suffix="min" value={c.duration} onChange={(v) => onChange({ duration: Math.max(0, v ?? 0) })} />
        <div className="field"><span>&nbsp;</span><button className="danger" onClick={onRemove}>Remove</button></div>
      </div>
      <details>
        <summary>Rotate position by a cycle {c.offsetRotation ? `(${rotCycle?.name ?? '?'})` : ''}</summary>
        {model.cycles.length === 0 ? <p className="muted small">Add a cycle in Setup first.</p> : (
          <div>
            <label className="field"><span>Cycle</span>
              <select value={c.offsetRotation?.cycleId ?? ''} onChange={(e) => {
                const cy = model.cycles.find((x) => x.id === e.target.value);
                onChange({ offsetRotation: cy ? { cycleId: cy.id, offsets: Array.from({ length: cy.length }, (_, i) => c.offsetRotation?.offsets[i] ?? c.offset) } : undefined });
              }}>
                <option value="">— fixed position —</option>
                {model.cycles.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
              </select>
            </label>
            {c.offsetRotation && (
              <div className="offsets">
                {c.offsetRotation.offsets.map((o, i) => (
                  <label key={i} className="field small"><span>Day {i + 1}</span>
                    <input type="number" min={0} value={o} onChange={(e) => onChange({ offsetRotation: { ...c.offsetRotation!, offsets: c.offsetRotation!.offsets.map((x, j) => (j === i ? Number(e.target.value) : x)) } })} />
                  </label>
                ))}
              </div>
            )}
          </div>
        )}
      </details>
    </div>
  );
}
