import { useRef, useState } from 'react';
import { askConfirm, inClaude, printView } from '../host';
import type { MeasurePeriod, Model, PersonalPlan } from '../../engine/types';
import { classTotals, dayToCSV, resolveAllGroups, resolveCycle, primaryCycle } from '../../engine/reports';
import { resolveDate } from '../../engine/resolve';
import { modelIssues } from '../../engine/validate';
import { exportModel, parseImport, duplicateModel } from '../../engine/persist';
import { fmtRange, hm, isValidISO, parseTime, todayISO, weekStart, addDays } from '../../engine/time';
import { uid } from '../../engine/edit';
import { cycleDayLabel } from '../../engine/cycles';
import { modelFromWizard, type WizardInput } from '../../fixtures/demo';
import { Timeline, type TimelineColumn } from '../Timeline';
import { IssueList, Modal, ScaleControl } from '../common';
import { IdentityBadge } from '../Identity';
import { download, type Library } from '../store';


// ======================================================= Reports & print
export function ReportsView({ model, date, setDate, scale, setScale }: { model: Model; date: string; setDate: (d: string) => void; scale: number; setScale: (n: number) => void }) {
  const [groupId, setGroupId] = useState(model.groups[0]?.id ?? '');
  const [period, setPeriod] = useState<MeasurePeriod>('week');
  const { rows, days, issues } = classTotals(model, groupId, period, date);
  const cyc = primaryCycle(model, groupId);
  const printCols: TimelineColumn[] = days.map((d, i) => ({
    key: `${i}`, title: d.date ?? (cyc ? cycleDayLabel(cyc, d.cycleDays[cyc.id]) : `Day ${i + 1}`), subtitle: d.templateName, day: d,
  }));
  return (
    <div className="reports">
      <div className="toolbar no-print">
        <label className="field inline"><span>Group</span>
          <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>{model.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
        </label>
        <div className="seg">
          {(['day', 'week', 'cycle'] as const).map((p) => <button key={p} className={period === p ? 'on' : ''} onClick={() => setPeriod(p)}>{p === 'cycle' ? `Full cycle${cyc ? ` (${cyc.name})` : ''}` : p}</button>)}
        </div>
        {period !== 'cycle' && <input type="date" value={date} onChange={(e) => isValidISO(e.target.value) && setDate(e.target.value)} />}
        <button onClick={() => download(`${model.name}-${period}.csv`, dayToCSV(model, days), 'text/csv')}>Export CSV</button>
        <button onClick={() => void printView(`${model.name} ${period}`)} title={inClaude() ? 'Saves a printable page: open it and print from your browser' : undefined}>{inClaude() ? 'Printable page' : 'Print / PDF'}</button>
        <ScaleControl scale={scale} setScale={setScale} />
      </div>
      <div className="print-only print-title">
        <h2>{model.name} — {model.groups.find((g) => g.id === groupId)?.name}</h2>
        <p>{period === 'cycle' ? `Full cycle` : period === 'week' ? `Week of ${weekStart(date)}` : date}</p>
      </div>
      <div className="report-grid">
        <section className="panel">
          <h3>Net instructional minutes per {period}</h3>
          <table className="mini totals">
            <thead><tr><th>Class</th><th>Net min</th><th>Hours</th><th>Min</th><th>Max</th><th>Status</th></tr></thead>
            <tbody>
              {rows.map((r) => {
                const c = model.classes.find((x) => x.id === r.classId)!;
                return (
                  <tr key={r.classId} className={`st-${r.status}`}>
                    <td><IdentityBadge a={c.appearance} label={c.short || c.name} /> {r.name}</td>
                    <td>{r.minutes}</td><td>{(r.minutes / 60).toFixed(1)}</td>
                    <td>{r.min ?? '—'}</td><td>{r.max ?? '—'}</td>
                    <td>{r.status === 'ok' ? '✓ ok' : r.status === 'under' ? '▼ under' : r.status === 'over' ? '▲ over' : ''}</td>
                  </tr>
                );
              })}
              {rows.length === 0 && <tr><td colSpan={6} className="muted">No instructional time found for this period.</td></tr>}
            </tbody>
          </table>
          <p className="muted small">Counts only net instruction: lunch, passing time and nested interruptions are excluded. Where staggered lunch groups differ, the lowest (worst-case) group is counted. Constraints apply when their "measured per" matches the selected period.</p>
          <IssueList model={model} issues={issues} title="Constraint warnings" empty="No min/max violations for this period." />
        </section>
        <section className="panel print-area">
          <h3 className="no-print">Printable schedule ({days.length} day{days.length === 1 ? '' : 's'})</h3>
          <Timeline model={model} columns={printCols} scale={scale} colWidth={printCols.length > 5 ? 120 : 160} />
        </section>
      </div>
    </div>
  );
}

// ======================================================= Personal planner (private, separate storage)
export function PlannerView({ model, plans, setPlans, date, setDate }: {
  model: Model; plans: PersonalPlan[]; setPlans: (f: (p: PersonalPlan[]) => PersonalPlan[]) => void; date: string; setDate: (d: string) => void;
}) {
  const [groupId, setGroupId] = useState(model.groups[0]?.id ?? '');
  const day = resolveDate(model, groupId, date);
  const instructional = day?.blocks.filter((b) => b.netMinutes > 0) ?? [];
  const [blockId, setBlockId] = useState<string>('');
  const block = instructional.find((b) => b.id === blockId) ?? instructional[0];
  const plan = block ? plans.find((p) => p.modelId === model.id && p.date === date && p.groupId === groupId && p.blockId === block.id) : undefined;
  const used = plan?.segments.reduce((s, x) => s + x.minutes, 0) ?? 0;
  const available = block?.netMinutes ?? 0;

  const upsert = (segments: PersonalPlan['segments']) => {
    if (!block) return;
    setPlans((ps) => {
      const existing = ps.find((p) => p.modelId === model.id && p.date === date && p.groupId === groupId && p.blockId === block.id);
      if (existing) return ps.map((p) => (p === existing ? { ...p, segments } : p));
      return [...ps, { id: uid('pp'), modelId: model.id, date, groupId, blockId: block.id, classId: block.classId ?? undefined, segments }];
    });
  };

  const cls = block?.classId ? model.classes.find((c) => c.id === block.classId) : undefined;
  // Lay segments into the instructional segments of the block (worst-case audience)
  const audience = block ? Object.entries(block.netByAudience).sort((a, b) => a[1] - b[1])[0]?.[0] ?? '' : '';
  const free = block ? [...(block.segmentsByAudience[audience] ?? [])] : [];
  const placed: { label: string; start: number; end: number }[] = [];
  if (plan) {
    let si = 0;
    let cursor = free[0]?.[0] ?? 0;
    for (const seg of plan.segments) {
      let left = seg.minutes;
      while (left > 0 && si < free.length) {
        const [, e] = free[si];
        const take = Math.min(left, e - cursor);
        if (take > 0) placed.push({ label: seg.label, start: cursor, end: cursor + take });
        cursor += take; left -= take;
        if (cursor >= e) { si++; cursor = free[si]?.[0] ?? cursor; }
      }
    }
  }

  return (
    <div className="planner">
      <div className="banner info">Personal lesson plans are private to this browser and stored separately. They never change the school schedule.</div>
      <div className="toolbar">
        <input type="date" value={date} onChange={(e) => isValidISO(e.target.value) && setDate(e.target.value)} />
        <label className="field inline"><span>Group</span>
          <select value={groupId} onChange={(e) => setGroupId(e.target.value)}>{model.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
        </label>
        <label className="field inline"><span>Class period</span>
          <select value={block?.id ?? ''} onChange={(e) => setBlockId(e.target.value)}>
            {instructional.map((b) => <option key={b.id} value={b.id}>{fmtRange(b.start, b.end)} — {model.classes.find((c) => c.id === b.classId)?.name ?? b.label} ({b.netMinutes} min)</option>)}
          </select>
        </label>
      </div>
      {!block ? <div className="panel"><p>No instructional periods on this date for this group.</p></div> : (
        <div className="report-grid">
          <section className="panel">
            <h3>{cls?.name ?? block.label} · {fmtRange(block.start, block.end)}</h3>
            <p>Net instructional time: <b>{available} min</b>{audience ? ` (${audience})` : ''} · planned <b>{used} min</b> ·{' '}
              <span className={used > available ? 'bad' : 'good'}>{used > available ? `${used - available} min over` : `${available - used} min free`}</span></p>
            <table className="mini">
              <thead><tr><th>Segment</th><th>Minutes</th><th>Notes</th><th /></tr></thead>
              <tbody>
                {(plan?.segments ?? []).map((s, i) => (
                  <tr key={s.id}>
                    <td><input value={s.label} onChange={(e) => upsert(plan!.segments.map((x) => (x.id === s.id ? { ...x, label: e.target.value } : x)))} /></td>
                    <td><input type="number" min={1} value={s.minutes} onChange={(e) => upsert(plan!.segments.map((x) => (x.id === s.id ? { ...x, minutes: Math.max(1, Number(e.target.value)) } : x)))} /></td>
                    <td><input value={s.notes ?? ''} onChange={(e) => upsert(plan!.segments.map((x) => (x.id === s.id ? { ...x, notes: e.target.value } : x)))} /></td>
                    <td>
                      <button className="small" disabled={i === 0} onClick={() => { const a = [...plan!.segments]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; upsert(a); }}>↑</button>
                      <button className="danger small" onClick={() => upsert(plan!.segments.filter((x) => x.id !== s.id))}>✕</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="btn-row">
              {['Do now', 'Mini-lesson', 'Guided practice', 'Independent work', 'Exit ticket'].map((l) => (
                <button key={l} className="small" onClick={() => upsert([...(plan?.segments ?? []), { id: uid('seg'), label: l, minutes: l === 'Do now' || l === 'Exit ticket' ? 5 : 15 }])}>+ {l}</button>
              ))}
            </div>
          </section>
          <section className="panel">
            <h3>Plan inside the period</h3>
            <div className="plan-strip">
              {block.children.map((k) => (
                <div key={k.id} className="plan-int" style={{ top: `${((k.start - block.start) / (block.end - block.start)) * 100}%`, height: `${((k.end - k.start) / (block.end - block.start)) * 100}%` }}>
                  {k.label}{k.audience ? ` (${k.audience})` : ''}
                </div>
              ))}
              {placed.map((p, i) => (
                <div key={i} className="plan-seg" style={{ top: `${((p.start - block.start) / (block.end - block.start)) * 100}%`, height: `${((p.end - p.start) / (block.end - block.start)) * 100}%` }}>
                  {p.label} <span className="muted">{fmtRange(p.start, p.end)}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

// ======================================================= Model library
export function LibraryView({ lib, model, selectModel, addModel, removeModel, renameModel }: {
  lib: Library; model: Model; selectModel: (id: string) => void; addModel: (m: Model, activate?: boolean) => void;
  removeModel: (id: string) => void; renameModel: (id: string, n: string) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string; details?: string[] } | null>(null);
  const [wizard, setWizard] = useState(false);
  const [cmp, setCmp] = useState<[string, string]>([lib.models[0]?.id ?? '', lib.models[1]?.id ?? '']);

  const onImport = async (f: File) => {
    const text = await f.text();
    const r = parseImport(text);
    if (r.errors.length) { setMsg({ kind: 'err', text: `Import refused: ${f.name}`, details: r.errors }); return; }
    let m = r.model!;
    if (lib.models.some((x) => x.id === m.id)) m = duplicateModel(m, `${m.name} (imported)`);
    addModel(m);
    setMsg({ kind: 'ok', text: `Imported "${m.name}".`, details: r.warnings });
  };

  return (
    <div className="library">
      <div className="toolbar">
        <button onClick={() => setWizard(true)}>+ New schedule (setup wizard)</button>
        <button onClick={() => fileRef.current?.click()}>Import JSON…</button>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ''; }} />
      </div>
      {msg && (
        <div className={`banner ${msg.kind === 'err' ? 'err' : 'info'}`}>
          {msg.text}
          {msg.details && msg.details.length > 0 && <ul>{msg.details.map((d, i) => <li key={i}>{d}</li>)}</ul>}
          <button onClick={() => setMsg(null)}>Dismiss</button>
        </div>
      )}
      <table className="mini lib">
        <thead><tr><th>Model</th><th>Groups</th><th>Templates</th><th>Exceptions</th><th>Checks</th><th>Updated</th><th /></tr></thead>
        <tbody>
          {lib.models.map((m) => {
            const iss = modelIssues(m);
            return (
              <tr key={m.id} className={m.id === model.id ? 'on' : ''}>
                <td>
                  <input value={m.name} onChange={(e) => renameModel(m.id, e.target.value)} />
                  {m.fixture && <span className="pill">reference fixture</span>}
                  <div className="muted small">{m.description}</div>
                </td>
                <td>{m.groups.length}</td><td>{m.templates.length}</td><td>{m.calendar.length + m.overrides.length}</td>
                <td>{iss.filter((i) => i.severity === 'error').length ? `${iss.filter((i) => i.severity === 'error').length} errors` : 'ok'}</td>
                <td className="small">{m.updatedAt.slice(0, 16).replace('T', ' ')}</td>
                <td className="btns">
                  <button disabled={m.id === model.id} onClick={() => selectModel(m.id)}>{m.id === model.id ? 'Open' : 'Open'}</button>
                  <button onClick={() => addModel(duplicateModel(m), false)}>Duplicate</button>
                  <button onClick={() => download(`${m.name.replace(/[^\w-]+/g, '_')}.json`, exportModel(m))}>Export</button>
                  <button className="danger" onClick={async () => { if (await askConfirm(inClaude() ? `Delete "${m.name}"? It is removed from every device you use. Export it first if you want a copy.` : `Delete "${m.name}" from this browser? Export it first if you want a copy.`)) removeModel(m.id); }}>Delete</button>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <section className="panel">
        <h3>Compare scenarios</h3>
        <div className="toolbar">
          {[0, 1].map((i) => (
            <select key={i} value={cmp[i]} onChange={(e) => setCmp(i === 0 ? [e.target.value, cmp[1]] : [cmp[0], e.target.value])}>
              {lib.models.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          ))}
        </div>
        <CompareModels a={lib.models.find((m) => m.id === cmp[0])} b={lib.models.find((m) => m.id === cmp[1])} />
      </section>

      {model.fixture && (
        <section className="panel">
          <h3>Fixture notes — {model.name}</h3>
          <p className="small">Source: <code>{model.fixture.source}</code> · transcribed {model.fixture.transcribed}</p>
          <h4>Assumptions</h4><ul className="small">{model.fixture.assumptions.map((a, i) => <li key={i}>{a}</li>)}</ul>
          <h4>Ambiguities (not guessed)</h4><ul className="small">{model.fixture.ambiguities.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </section>
      )}

      {wizard && <Wizard onClose={() => setWizard(false)} onCreate={(m) => { addModel(m); setWizard(false); }} />}
    </div>
  );
}

function CompareModels({ a, b }: { a?: Model; b?: Model }) {
  if (!a || !b) return null;
  const summary = (m: Model) => {
    const g = m.groups[0];
    if (!g) return { totals: {} as Record<string, number>, issues: 0, minutes: 0 };
    const c = primaryCycle(m, g.id);
    const days = c ? resolveCycle(m, g.id, c) : [resolveDate(m, g.id, todayISO())].filter(Boolean);
    const totals: Record<string, number> = {};
    let minutes = 0;
    for (const d of days) for (const bl of d!.blocks) {
      const name = m.classes.find((x) => x.id === bl.classId)?.name;
      if (name) totals[name] = (totals[name] ?? 0) + bl.netMinutes;
      minutes += bl.netMinutes;
    }
    const iss = days.reduce((s, d) => s + d!.issues.filter((i) => i.severity !== 'info').length, 0) + modelIssues(m).filter((i) => i.severity !== 'info').length;
    return { totals, issues: iss, minutes, days: days.length };
  };
  const sa = summary(a), sb = summary(b);
  const names = Array.from(new Set([...Object.keys(sa.totals), ...Object.keys(sb.totals)]));
  return (
    <table className="mini">
      <thead><tr><th>Net instruction over one cycle (first group)</th><th>{a.name}</th><th>{b.name}</th><th>Δ</th></tr></thead>
      <tbody>
        {names.map((n) => <tr key={n}><td>{n}</td><td>{sa.totals[n] ?? 0}</td><td>{sb.totals[n] ?? 0}</td><td>{(sb.totals[n] ?? 0) - (sa.totals[n] ?? 0)}</td></tr>)}
        <tr><td><b>All instruction</b></td><td>{sa.minutes}</td><td>{sb.minutes}</td><td>{sb.minutes - sa.minutes}</td></tr>
        <tr><td><b>Errors + warnings</b></td><td>{sa.issues}</td><td>{sb.issues}</td><td>{sb.issues - sa.issues}</td></tr>
      </tbody>
    </table>
  );
}

function Wizard({ onClose, onCreate }: { onClose: () => void; onCreate: (m: Model) => void }) {
  const [w, setW] = useState<WizardInput>({
    name: 'New schedule', dayStart: hm(8, 0), dayEnd: hm(15, 0), groups: ['Grade 7', 'Grade 8'],
    subjects: ['ELA', 'Math', 'Science', 'Social Studies', 'Specials', 'Elective'], periods: 6, periodMinutes: 50,
    passing: 3, cycleLength: 6, anchorDate: addDays(weekStart(todayISO()), 7), lunchAfterPeriod: 4, lunchMinutes: 30,
  });
  const set = (p: Partial<WizardInput>) => setW({ ...w, ...p });
  const total = w.periods * w.periodMinutes + Math.max(0, w.periods - 1 + (w.lunchAfterPeriod ? 1 : 0)) * w.passing + (w.lunchAfterPeriod ? w.lunchMinutes : 0);
  const fits = w.dayStart + total <= w.dayEnd;
  return (
    <Modal title="Setup wizard" onClose={onClose} wide>
      <p className="muted small">Everything is optional and editable later. This builds one valid starting day per group.</p>
      <div className="grid3">
        <label className="field"><span>Schedule name</span><input value={w.name} onChange={(e) => set({ name: e.target.value })} /></label>
        <label className="field"><span>Day starts</span><input type="time" value={`${String(Math.floor(w.dayStart / 60)).padStart(2, '0')}:${String(w.dayStart % 60).padStart(2, '0')}`} onChange={(e) => { const v = parseTime(e.target.value); if (v != null) set({ dayStart: v }); }} /></label>
        <label className="field"><span>Dismissal (hard stop)</span><input type="time" value={`${String(Math.floor(w.dayEnd / 60)).padStart(2, '0')}:${String(w.dayEnd % 60).padStart(2, '0')}`} onChange={(e) => { const v = parseTime(e.target.value); if (v != null) set({ dayEnd: v }); }} /></label>
        <label className="field"><span>Grades / teams (comma separated)</span><input value={w.groups.join(', ')} onChange={(e) => set({ groups: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} /></label>
        <label className="field"><span>Subjects (comma separated)</span><input value={w.subjects.join(', ')} onChange={(e) => set({ subjects: e.target.value.split(',').map((s) => s.trim()).filter(Boolean) })} /></label>
        <label className="field"><span>Periods per day</span><input type="number" min={1} max={14} value={w.periods} onChange={(e) => set({ periods: Math.max(1, Number(e.target.value)) })} /></label>
        <label className="field"><span>Period length (min)</span><input type="number" min={5} value={w.periodMinutes} onChange={(e) => set({ periodMinutes: Math.max(5, Number(e.target.value)) })} /></label>
        <label className="field"><span>Passing time (min)</span><input type="number" min={0} value={w.passing} onChange={(e) => set({ passing: Math.max(0, Number(e.target.value)) })} /></label>
        <label className="field"><span>Rotation length (days; 1 = none)</span><input type="number" min={1} value={w.cycleLength} onChange={(e) => set({ cycleLength: Math.max(1, Number(e.target.value)) })} /></label>
        <label className="field"><span>Rotation Day 1 date</span><input type="date" value={w.anchorDate} onChange={(e) => set({ anchorDate: e.target.value })} /></label>
        <label className="field"><span>Lunch after period (0 = none)</span><input type="number" min={0} max={w.periods} value={w.lunchAfterPeriod} onChange={(e) => set({ lunchAfterPeriod: Math.max(0, Number(e.target.value)) })} /></label>
        <label className="field"><span>Lunch length (min)</span><input type="number" min={5} value={w.lunchMinutes} onChange={(e) => set({ lunchMinutes: Math.max(5, Number(e.target.value)) })} /></label>
      </div>
      <p className={fits ? 'good' : 'bad'}>
        Planned day: {total} min → ends {fmtRange(w.dayStart, w.dayStart + total).split('–')[1]} · {fits ? `${w.dayEnd - w.dayStart - total} min before dismissal` : `${w.dayStart + total - w.dayEnd} min past dismissal (you can still create it and fix it on the canvas)`}
      </p>
      <div className="btn-row"><button className="primary" onClick={() => onCreate(modelFromWizard(w))}>Create schedule</button><button onClick={onClose}>Cancel</button></div>
    </Modal>
  );
}

export function useAllIssues(model: Model, date: string) {
  return resolveAllGroups(model, date).issues;
}
