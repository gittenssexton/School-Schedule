import { useState } from 'react';
import { askConfirm } from '../host';
import type { AdvanceRule, Appearance, BlockKind, ClassDef, Cycle, MeasurePeriod, Model, Overlay, Teacher } from '../../engine/types';
import { BLOCK_KINDS } from '../../engine/types';
import { ICONS, PATTERNS, PRESETS, autoAppearance, defaultAppearance } from '../../engine/appearance';
import { WEEKDAY_NAMES, fmtRange, isValidISO } from '../../engine/time';
import { modelIssues } from '../../engine/validate';
import { uid } from '../../engine/edit';
import { IdentityBadge, identityStyle, Emblem } from '../Identity';
import { NumberField, TimeField } from '../Inspector';
import { IssueList } from '../common';

type Update = (f: (m: Model) => Model) => void;

// ======================================================= Classes + identity designer
export function ClassesView({ model, update }: { model: Model; update: Update }) {
  const [sel, setSel] = useState(model.classes[0]?.id ?? '');
  const [gray, setGray] = useState(false);
  const c = model.classes.find((x) => x.id === sel);
  const setClass = (patch: Partial<ClassDef>) => update((m) => ({ ...m, classes: m.classes.map((x) => (x.id === sel ? { ...x, ...patch } : x)) }));
  const setA = (patch: Partial<Appearance>) => c && setClass({ appearance: { ...c.appearance, ...patch } });

  const add = () => {
    const id = uid('cls');
    update((m) => ({ ...m, classes: [...m.classes, { id, name: 'New class', short: 'NEW', kind: 'class', appearance: defaultAppearance(m.classes.length) }] }));
    setSel(id);
  };
  const remove = async () => {
    if (!c) return;
    const used = model.templates.some((t) => t.blocks.some((b) => (b.content.mode === 'fixed' && b.content.classId === c.id) || (b.content.mode === 'rotation' && b.content.sequence.some((s) => s.classId === c.id))));
    if (used && !(await askConfirm(`${c.name} is used in day templates. Delete anyway? Those slots will show as empty.`))) return;
    update((m) => ({ ...m, classes: m.classes.filter((x) => x.id !== c.id) }));
    setSel(model.classes.find((x) => x.id !== c.id)?.id ?? '');
  };

  return (
    <div className="classes">
      <div className="class-list">
        <div className="btn-row">
          <button onClick={add}>+ Class</button>
          <button onClick={() => update((m) => ({ ...m, classes: m.classes.map((x, i) => ({ ...x, appearance: autoAppearance(i) })) }))}
            title="Give every class a distinct color + pattern + emblem">Auto-assign identities</button>
          <button onClick={() => update((m) => ({ ...m, classes: m.classes.map((x) => ({ ...x, appearance: { ...x.appearance, colorOnly: true } })) }))}>All color-only</button>
          <label className="check"><input type="checkbox" checked={gray} onChange={(e) => setGray(e.target.checked)} /> Grayscale preview</label>
        </div>
        <ul className={gray ? 'grayscale' : ''}>
          {model.classes.map((x) => (
            <li key={x.id} className={x.id === sel ? 'on' : ''} onClick={() => setSel(x.id)}>
              <IdentityBadge a={x.appearance} label={x.short || x.name} />
              <span>{x.name}</span>
              <span className="muted small">{x.kind}</span>
            </li>
          ))}
        </ul>
      </div>
      {c ? (
        <div className="designer">
          <h3>Class</h3>
          <div className="grid3">
            <label className="field"><span>Name</span><input value={c.name} onChange={(e) => setClass({ name: e.target.value })} /></label>
            <label className="field"><span>Short label</span><input value={c.short} maxLength={8} onChange={(e) => setClass({ short: e.target.value })} /></label>
            <label className="field"><span>Type</span>
              <select value={c.kind} onChange={(e) => setClass({ kind: e.target.value as ClassDef['kind'] })}>{BLOCK_KINDS.map((k) => <option key={k}>{k}</option>)}</select>
            </label>
            <label className="field"><span>Teacher</span>
              <select value={c.teacherId ?? ''} onChange={(e) => setClass({ teacherId: e.target.value || undefined })}>
                <option value="">—</option>
                {model.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <NumberField label="Min instruction" suffix="min" value={c.minMinutes} onChange={(v) => setClass({ minMinutes: v })} placeholder="none" />
            <NumberField label="Max instruction" suffix="min" value={c.maxMinutes} onChange={(v) => setClass({ maxMinutes: v })} placeholder="none" />
            <label className="field"><span>Measured per</span>
              <select value={c.measure ?? 'week'} onChange={(e) => setClass({ measure: e.target.value as MeasurePeriod })}>
                <option value="day">day</option><option value="week">week</option><option value="cycle">cycle</option>
              </select>
            </label>
          </div>
          <p className="muted small">Min/max count net instruction only (lunch, passing and other interruptions excluded). Values are school-defined, not legal standards.</p>

          <h3>Identity designer</h3>
          <div className="designer-grid">
            <div>
              <div className="grid2">
                <label className="field"><span>Primary color</span><input type="color" value={c.appearance.primary} onChange={(e) => setA({ primary: e.target.value })} /></label>
                <label className="field"><span>Secondary color</span><input type="color" value={c.appearance.secondary} onChange={(e) => setA({ secondary: e.target.value })} /></label>
              </div>
              <label className="check"><input type="checkbox" checked={c.appearance.colorOnly} onChange={(e) => setA({ colorOnly: e.target.checked })} /> Color only (no pattern or emblem)</label>
              <div className={c.appearance.colorOnly ? 'disabled' : ''}>
                <div className="field"><span>Pattern</span>
                  <div className="chooser">
                    {PATTERNS.map((p) => (
                      <button key={p} className={c.appearance.pattern === p ? 'on' : ''} onClick={() => setA({ pattern: p, colorOnly: false })} title={p}>
                        <span className="swatch" style={identityStyle({ ...c.appearance, pattern: p, colorOnly: false, placement: 'full', icon: 'none' })} />
                        <span className="small">{p}</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="field"><span>Emblem</span>
                  <div className="chooser">
                    {ICONS.map((i) => (
                      <button key={i} className={c.appearance.icon === i ? 'on' : ''} onClick={() => setA({ icon: i, colorOnly: false })} title={i}>
                        {i === 'none' ? <span className="small">none</span> : <Emblem icon={i} size={20} color={c.appearance.secondary} />}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid2">
                  <label className="field"><span>Pattern placement</span>
                    <select value={c.appearance.placement} onChange={(e) => setA({ placement: e.target.value as Appearance['placement'] })}>
                      <option value="full">Full block</option><option value="band-left">Left band</option><option value="band-top">Top band</option><option value="corner">Corner</option>
                    </select>
                  </label>
                  <label className="field"><span>Intensity {Math.round(c.appearance.intensity * 100)}%</span>
                    <input type="range" min={0.1} max={1} step={0.05} value={c.appearance.intensity} onChange={(e) => setA({ intensity: Number(e.target.value) })} />
                  </label>
                </div>
              </div>
              <div className="field"><span>Presets</span>
                <div className="chooser">
                  {PRESETS.map((p) => (
                    <button key={p.name} onClick={() => setA({ ...p.a })} title={p.name}><IdentityBadge a={p.a} label={p.name} /></button>
                  ))}
                </div>
              </div>
              <div className="btn-row"><button className="danger" onClick={remove}>Delete class</button></div>
            </div>
            <div className="preview-col">
              <span className="muted small">Instant preview</span>
              <div className="preview-block" style={identityStyle(c.appearance)}>
                {!c.appearance.colorOnly && c.appearance.icon !== 'none' && <span className="tl-emblem"><Emblem icon={c.appearance.icon} size={30} color={c.appearance.secondary} /></span>}
                <span className="label-chip"><b>{c.name}</b> 9:10–10:00</span>
                <span className="label-chip sub">50 min</span>
              </div>
              <span className="muted small">Grayscale / print</span>
              <div className="preview-block grayscale" style={identityStyle(c.appearance)}>
                {!c.appearance.colorOnly && c.appearance.icon !== 'none' && <span className="tl-emblem"><Emblem icon={c.appearance.icon} size={30} color={c.appearance.secondary} /></span>}
                <span className="label-chip"><b>{c.name}</b> 9:10–10:00</span>
              </div>
              <p className="muted small">Identity belongs to the class, not the time slot, so it follows the class through every rotation.</p>
            </div>
          </div>
        </div>
      ) : <div className="panel"><p>No classes yet.</p></div>}
    </div>
  );
}

// ======================================================= Setup
export function SetupView({ model, update }: { model: Model; update: Update }) {
  const s = model.settings;
  const setS = (patch: Partial<typeof s>) => update((m) => ({ ...m, settings: { ...m.settings, ...patch } }));
  const setCycle = (id: string, patch: Partial<Cycle>) => update((m) => ({ ...m, cycles: m.cycles.map((c) => (c.id === id ? { ...c, ...patch } : c)) }));
  const setTeacher = (id: string, patch: Partial<Teacher>) => update((m) => ({ ...m, teachers: m.teachers.map((t) => (t.id === id ? { ...t, ...patch } : t)) }));
  const issues = modelIssues(model);

  return (
    <div className="setup">
      <section className="panel">
        <h3>Model</h3>
        <div className="grid2">
          <label className="field"><span>Name</span><input value={model.name} onChange={(e) => update((m) => ({ ...m, name: e.target.value }))} /></label>
          <label className="field"><span>Description</span><input value={model.description ?? ''} onChange={(e) => update((m) => ({ ...m, description: e.target.value }))} /></label>
        </div>
        <div className="grid3">
          <NumberField label="Default passing time" suffix="min" value={s.defaultPassing} onChange={(v) => setS({ defaultPassing: Math.max(0, v ?? 0) })} />
          <NumberField label="Default lunch length" suffix="min" value={s.defaultLunchMinutes} onChange={(v) => setS({ defaultLunchMinutes: Math.max(1, v ?? 30) })} />
          <NumberField label="Cafeteria capacity (groups at once)" value={s.cafeteriaCapacity} placeholder="unlimited" onChange={(v) => setS({ cafeteriaCapacity: v })} />
        </div>
        <p className="muted small">30-minute lunch is an editable default, not a legal requirement. Verify local guidance before claiming compliance.</p>
        <h4>Cafeteria windows</h4>
        {s.cafeteriaWindows.map((w) => (
          <div key={w.id} className="row">
            <input value={w.label} onChange={(e) => setS({ cafeteriaWindows: s.cafeteriaWindows.map((x) => (x.id === w.id ? { ...x, label: e.target.value } : x)) })} />
            <TimeField label="from" value={w.start} onChange={(v) => setS({ cafeteriaWindows: s.cafeteriaWindows.map((x) => (x.id === w.id ? { ...x, start: v } : x)) })} />
            <TimeField label="to" value={w.end} onChange={(v) => setS({ cafeteriaWindows: s.cafeteriaWindows.map((x) => (x.id === w.id ? { ...x, end: v } : x)) })} />
            <button className="danger small" onClick={() => setS({ cafeteriaWindows: s.cafeteriaWindows.filter((x) => x.id !== w.id) })}>✕</button>
          </div>
        ))}
        <button className="small" onClick={() => setS({ cafeteriaWindows: [...s.cafeteriaWindows, { id: uid('cw'), label: 'Cafeteria', start: 11 * 60, end: 13 * 60 }] })}>+ Window</button>
      </section>

      <section className="panel">
        <h3>Grades / teams</h3>
        {model.groups.map((g) => (
          <div key={g.id} className="row">
            <input value={g.name} onChange={(e) => update((m) => ({ ...m, groups: m.groups.map((x) => (x.id === g.id ? { ...x, name: e.target.value } : x)) }))} />
            <span className="muted small">{model.templates.filter((t) => t.groupId === g.id).length} template(s)</span>
            <button className="small" onClick={() => {
              const id = uid('grp');
              update((m) => ({
                ...m, groups: [...m.groups, { id, name: `${g.name} (copy)` }],
                templates: [...m.templates, ...m.templates.filter((t) => t.groupId === g.id).map((t) => ({ ...JSON.parse(JSON.stringify(t)), id: uid('tpl'), groupId: id }))],
              }));
            }}>Duplicate with templates</button>
            <button className="danger small" onClick={async () => {
              if (!(await askConfirm(`Delete ${g.name} and its templates?`))) return;
              update((m) => ({ ...m, groups: m.groups.filter((x) => x.id !== g.id), templates: m.templates.filter((t) => t.groupId !== g.id), overrides: m.overrides.filter((o) => o.groupId !== g.id) }));
            }}>✕</button>
          </div>
        ))}
        <button className="small" onClick={() => update((m) => ({ ...m, groups: [...m.groups, { id: uid('grp'), name: `Group ${m.groups.length + 1}` }] }))}>+ Group</button>

        <h4>Day templates</h4>
        <table className="mini">
          <thead><tr><th>Group</th><th>Template</th><th>Used on</th><th /></tr></thead>
          <tbody>
            {model.templates.map((t) => (
              <tr key={t.id}>
                <td>{model.groups.find((g) => g.id === t.groupId)?.name}</td>
                <td><input value={t.name} onChange={(e) => update((m) => ({ ...m, templates: m.templates.map((x) => (x.id === t.id ? { ...x, name: e.target.value } : x)) }))} /></td>
                <td>
                  <select value={t.selector.kind === 'cycleDays' ? `cy:${t.selector.cycleId}` : t.selector.kind === 'weekdays' ? 'wd' : t.selector.kind}
                    onChange={(e) => {
                      const v = e.target.value;
                      const sel = v === 'default' ? { kind: 'default' as const } : v === 'manual' ? { kind: 'manual' as const } : v === 'wd' ? { kind: 'weekdays' as const, days: [1, 2, 3, 4, 5] } : { kind: 'cycleDays' as const, cycleId: v.slice(3), days: [1] };
                      update((m) => ({ ...m, templates: m.templates.map((x) => (x.id === t.id ? { ...x, selector: sel } : x)) }));
                    }}>
                    <option value="default">Every day (default)</option>
                    <option value="manual">Only when chosen (special)</option>
                    <option value="wd">Selected weekdays</option>
                    {model.cycles.map((c) => <option key={c.id} value={`cy:${c.id}`}>Selected days of {c.name}</option>)}
                  </select>
                  {t.selector.kind === 'cycleDays' && (() => {
                    const sel = t.selector;
                    const cy = model.cycles.find((c) => c.id === sel.cycleId);
                    return <span className="daypick">{Array.from({ length: cy?.length ?? 0 }, (_, i) => i + 1).map((d) => (
                      <label key={d} className="check small"><input type="checkbox" checked={sel.days.includes(d)} onChange={(e) => {
                        const days = e.target.checked ? [...sel.days, d].sort((a, b) => a - b) : sel.days.filter((x) => x !== d);
                        update((m) => ({ ...m, templates: m.templates.map((x) => (x.id === t.id ? { ...x, selector: { ...sel, days } } : x)) }));
                      }} />{d}</label>
                    ))}</span>;
                  })()}
                  {t.selector.kind === 'weekdays' && (() => {
                    const sel = t.selector;
                    return <span className="daypick">{[1, 2, 3, 4, 5, 6, 7].map((d) => (
                      <label key={d} className="check small"><input type="checkbox" checked={sel.days.includes(d)} onChange={(e) => {
                        const days = e.target.checked ? [...sel.days, d].sort() : sel.days.filter((x) => x !== d);
                        update((m) => ({ ...m, templates: m.templates.map((x) => (x.id === t.id ? { ...x, selector: { kind: 'weekdays', days } } : x)) }));
                      }} />{WEEKDAY_NAMES[d]}</label>
                    ))}</span>;
                  })()}
                </td>
                <td><button className="danger small" onClick={async () => (await askConfirm(`Delete template "${t.name}"?`)) && update((m) => ({ ...m, templates: m.templates.filter((x) => x.id !== t.id) }))}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section className="panel">
        <h3>Rotation cycles</h3>
        <p className="muted small">Each cycle is independent (e.g. a 6-day academic rotation and a 2-day lunch order). A calendar weekday is never assumed to be a rotation day unless the cycle type is "weekday".</p>
        {model.cycles.map((c) => (
          <div key={c.id} className="cycle-ed">
            <div className="grid3">
              <label className="field"><span>Name</span><input value={c.name} onChange={(e) => setCycle(c.id, { name: e.target.value })} /></label>
              <label className="field"><span>Type</span>
                <select value={c.kind} onChange={(e) => setCycle(c.id, { kind: e.target.value as Cycle['kind'] })}>
                  <option value="counter">Counts school days</option><option value="weekday">Follows weekdays</option>
                </select>
              </label>
              <NumberField label="Length (days)" min={1} value={c.length} onChange={(v) => setCycle(c.id, { length: Math.max(1, v ?? 1), anchorDay: Math.min(c.anchorDay, Math.max(1, v ?? 1)) })} />
              <label className="field"><span>Anchor date</span><input type="date" value={c.anchorDate} onChange={(e) => isValidISO(e.target.value) && setCycle(c.id, { anchorDate: e.target.value })} /></label>
              <NumberField label="Cycle day on anchor date" min={1} value={c.anchorDay} onChange={(v) => setCycle(c.id, { anchorDay: Math.max(1, Math.min(c.length, v ?? 1)) })} />
              <div className="field"><span>School weekdays</span>
                <span className="daypick">{[1, 2, 3, 4, 5, 6, 7].map((d) => (
                  <label key={d} className="check small"><input type="checkbox" checked={c.weekdays.includes(d)} onChange={(e) => setCycle(c.id, { weekdays: e.target.checked ? [...c.weekdays, d].sort() : c.weekdays.filter((x) => x !== d) })} />{WEEKDAY_NAMES[d]}</label>
                ))}</span>
              </div>
            </div>
            <div className="rules">
              {(['weekend', 'holiday', 'snow', 'special'] as const).map((k) => (
                <label key={k} className="field inline"><span>{k === 'weekend' ? 'Non-school weekdays' : `${k[0].toUpperCase()}${k.slice(1)} days`}</span>
                  <select value={c.rules[k]} onChange={(e) => setCycle(c.id, { rules: { ...c.rules, [k]: e.target.value as AdvanceRule } })}>
                    <option value="pause">pause rotation</option><option value="advance">advance rotation</option>
                  </select>
                </label>
              ))}
              <button className="danger small" onClick={async () => (await askConfirm(`Delete cycle "${c.name}"? Rotating blocks that use it will show empty.`)) && update((m) => ({ ...m, cycles: m.cycles.filter((x) => x.id !== c.id) }))}>Delete cycle</button>
            </div>
          </div>
        ))}
        <button className="small" onClick={() => update((m) => ({ ...m, cycles: [...m.cycles, { id: uid('cyc'), name: `Cycle ${m.cycles.length + 1}`, kind: 'counter', length: 6, anchorDate: new Date().toISOString().slice(0, 10), anchorDay: 1, weekdays: [1, 2, 3, 4, 5], rules: { weekend: 'pause', holiday: 'pause', snow: 'pause', special: 'advance' } }] }))}>+ Cycle</button>
      </section>

      <OverlaysPanel model={model} update={update} />

      <section className="panel">
        <h3>Teachers &amp; availability</h3>
        {model.teachers.map((t) => (
          <div key={t.id} className="teacher-ed">
            <div className="row">
              <input value={t.name} onChange={(e) => setTeacher(t.id, { name: e.target.value })} />
              <button className="danger small" onClick={() => update((m) => ({ ...m, teachers: m.teachers.filter((x) => x.id !== t.id), classes: m.classes.map((c) => (c.teacherId === t.id ? { ...c, teacherId: undefined } : c)) }))}>✕</button>
            </div>
            {t.unavailable.map((w) => (
              <div key={w.id} className="row indent">
                <input value={w.label} placeholder="reason" onChange={(e) => setTeacher(t.id, { unavailable: t.unavailable.map((x) => (x.id === w.id ? { ...x, label: e.target.value } : x)) })} />
                <TimeField label="from" value={w.start} onChange={(v) => setTeacher(t.id, { unavailable: t.unavailable.map((x) => (x.id === w.id ? { ...x, start: v } : x)) })} />
                <TimeField label="to" value={w.end} onChange={(v) => setTeacher(t.id, { unavailable: t.unavailable.map((x) => (x.id === w.id ? { ...x, end: v } : x)) })} />
                <span className="daypick">{[1, 2, 3, 4, 5].map((d) => (
                  <label key={d} className="check small"><input type="checkbox" checked={!w.weekdays?.length || w.weekdays.includes(d)} onChange={(e) => {
                    const cur = w.weekdays?.length ? w.weekdays : [1, 2, 3, 4, 5];
                    const next = e.target.checked ? [...cur, d] : cur.filter((x) => x !== d);
                    setTeacher(t.id, { unavailable: t.unavailable.map((x) => (x.id === w.id ? { ...x, weekdays: next.length === 5 ? undefined : next } : x)) });
                  }} />{WEEKDAY_NAMES[d]}</label>
                ))}</span>
                <span className="muted small">{fmtRange(w.start, w.end)}</span>
                <button className="danger small" onClick={() => setTeacher(t.id, { unavailable: t.unavailable.filter((x) => x.id !== w.id) })}>✕</button>
              </div>
            ))}
            <button className="small indent" onClick={() => setTeacher(t.id, { unavailable: [...t.unavailable, { id: uid('un'), start: 12 * 60, end: 12 * 60 + 30, label: 'Unavailable' }] })}>+ Unavailable time</button>
          </div>
        ))}
        <button className="small" onClick={() => update((m) => ({ ...m, teachers: [...m.teachers, { id: uid('tch'), name: `Teacher ${m.teachers.length + 1}`, unavailable: [] }] }))}>+ Teacher</button>
        <p className="muted small">Assign teachers to classes on the Classes tab. Use fictional names when testing; no student records are stored.</p>
      </section>

      <section className="panel">
        <h3>Calendar exceptions</h3>
        <table className="mini">
          <thead><tr><th>Date</th><th>Type</th><th>Note</th><th /></tr></thead>
          <tbody>
            {[...model.calendar].sort((a, b) => (a.date < b.date ? -1 : 1)).map((e) => (
              <tr key={e.date}>
                <td>{e.date}</td>
                <td>
                  <select value={e.kind} onChange={(ev) => update((m) => ({ ...m, calendar: m.calendar.map((x) => (x.date === e.date ? { ...x, kind: ev.target.value as typeof e.kind } : x)) }))}>
                    <option value="instructional">instructional</option><option value="special">special</option><option value="snow">snow</option><option value="holiday">holiday</option>
                  </select>
                </td>
                <td><input value={e.note} onChange={(ev) => update((m) => ({ ...m, calendar: m.calendar.map((x) => (x.date === e.date ? { ...x, note: ev.target.value } : x)) }))} /></td>
                <td><button className="danger small" onClick={() => update((m) => ({ ...m, calendar: m.calendar.filter((x) => x.date !== e.date) }))}>✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        <AddCalendar model={model} update={update} />
      </section>

      <section className="panel">
        <IssueList model={model} issues={issues} title="Model checks" empty="No structural problems found." />
      </section>
    </div>
  );
}

function AddCalendar({ model, update }: { model: Model; update: Update }) {
  const [d, setD] = useState('');
  const [k, setK] = useState<'snow' | 'holiday' | 'special' | 'instructional'>('holiday');
  return (
    <div className="row">
      <input type="date" value={d} onChange={(e) => setD(e.target.value)} />
      <select value={k} onChange={(e) => setK(e.target.value as typeof k)}>
        <option value="holiday">holiday</option><option value="snow">snow</option><option value="special">special</option><option value="instructional">instructional</option>
      </select>
      <button className="small" disabled={!isValidISO(d) || model.calendar.some((c) => c.date === d)}
        onClick={() => { update((m) => ({ ...m, calendar: [...m.calendar, { date: d, kind: k, note: '' }] })); setD(''); }}>+ Add date</button>
    </div>
  );
}

// ======================================================= Overlays
const OVERLAY_PRESETS: { label: string; kind: BlockKind; start: number; end: number; color: string; reduces: boolean }[] = [
  { label: 'Breakfast', kind: 'breakfast', start: 7 * 60 + 30, end: 7 * 60 + 50, color: '#f2b84b', reduces: false },
  { label: 'Lunch wave', kind: 'lunch', start: 11 * 60 + 30, end: 12 * 60, color: '#e08a6d', reduces: true },
  { label: 'Recess', kind: 'recess', start: 12 * 60, end: 12 * 60 + 20, color: '#7cc47f', reduces: true },
  { label: 'Snack', kind: 'custom', start: 10 * 60, end: 10 * 60 + 10, color: '#c59ee0', reduces: false },
  { label: 'Duty', kind: 'duty', start: 7 * 60 + 30, end: 7 * 60 + 45, color: '#8fb3e8', reduces: false },
];

function OverlaysPanel({ model, update }: { model: Model; update: Update }) {
  const overlays = model.overlays ?? [];
  const setO = (id: string, patch: Partial<Overlay>) =>
    update((m) => ({ ...m, overlays: (m.overlays ?? []).map((o) => (o.id === id ? { ...o, ...patch } : o)) }));
  const add = (p: (typeof OVERLAY_PRESETS)[number]) =>
    update((m) => ({
      ...m,
      overlays: [...(m.overlays ?? []), { id: uid('ovl'), label: p.label, kind: p.kind, start: p.start, end: p.end, color: p.color, reducesInstruction: p.reduces, visible: true }],
    }));
  return (
    <section className="panel">
      <h3>Overlays</h3>
      <p className="muted small">
        Time bands drawn over the schedule, such as breakfast in classrooms, lunch waves, recess or duty. They never move or split blocks.
        Turn on <b>Takes instruction time</b> to subtract the overlapping minutes from the classes underneath. Lunch overlays also count in cafeteria checks.
        Use the <b>Overlays</b> checkbox in the top bar to show or hide them everywhere.
      </p>
      {overlays.length === 0 && <p className="muted small">No overlays yet. Add one below.</p>}
      {overlays.map((o) => (
        <div key={o.id} className="overlay-ed">
          <div className="row">
            <span className="ov-swatch" style={{ background: o.color }} />
            <input value={o.label} onChange={(e) => setO(o.id, { label: e.target.value })} aria-label="Overlay name" />
            <select value={o.kind} onChange={(e) => setO(o.id, { kind: e.target.value as BlockKind })} aria-label="Overlay type">
              {BLOCK_KINDS.map((k) => <option key={k}>{k}</option>)}
            </select>
            <TimeField label="from" value={o.start} onChange={(v) => setO(o.id, { start: v })} />
            <TimeField label="to" value={o.end} onChange={(v) => setO(o.id, { end: v })} />
            <label className="field"><span>Color</span><input type="color" value={o.color} onChange={(e) => setO(o.id, { color: e.target.value })} /></label>
            <button className="danger small" onClick={() => update((m) => ({ ...m, overlays: (m.overlays ?? []).filter((x) => x.id !== o.id) }))}>✕</button>
          </div>
          <div className="row">
            <label className="check"><input type="checkbox" checked={o.reducesInstruction} onChange={(e) => setO(o.id, { reducesInstruction: e.target.checked })} /> Takes instruction time</label>
            <label className="check"><input type="checkbox" checked={o.visible} onChange={(e) => setO(o.id, { visible: e.target.checked })} /> Visible</label>
            <span className={o.end <= o.start ? 'bad small' : 'muted small'}>
              {fmtRange(o.start, o.end)} · {Math.max(0, o.end - o.start)} min{o.end <= o.start ? ' — end must be after start' : ''}
            </span>
          </div>
          <div className="row">
            <span className="muted small">Groups:</span>
            <span className="daypick">
              {model.groups.map((g) => (
                <label key={g.id} className="check small">
                  <input type="checkbox" checked={!o.groupIds?.length || o.groupIds.includes(g.id)} onChange={(e) => {
                    const cur = o.groupIds?.length ? o.groupIds : model.groups.map((x) => x.id);
                    const next = e.target.checked ? [...cur, g.id] : cur.filter((x) => x !== g.id);
                    setO(o.id, { groupIds: next.length === model.groups.length ? undefined : next });
                  }} />{g.name}
                </label>
              ))}
            </span>
            <span className="muted small">Days:</span>
            <span className="daypick">
              {[1, 2, 3, 4, 5].map((d) => (
                <label key={d} className="check small">
                  <input type="checkbox" checked={!o.weekdays?.length || o.weekdays.includes(d)} onChange={(e) => {
                    const cur = o.weekdays?.length ? o.weekdays : [1, 2, 3, 4, 5];
                    const next = e.target.checked ? [...cur, d].sort() : cur.filter((x) => x !== d);
                    setO(o.id, { weekdays: next.length === 5 ? undefined : next });
                  }} />{WEEKDAY_NAMES[d]}
                </label>
              ))}
            </span>
          </div>
          <label className="field"><span>Note</span><input value={o.note ?? ''} onChange={(e) => setO(o.id, { note: e.target.value || undefined })} /></label>
        </div>
      ))}
      <div className="btn-row">
        {OVERLAY_PRESETS.map((p) => <button key={p.label} className="small" onClick={() => add(p)}>+ {p.label}</button>)}
      </div>
    </section>
  );
}
