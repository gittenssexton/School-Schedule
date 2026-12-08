import { useState } from 'react';
import { askText } from '../host';
import type { CalendarKind, DayTemplate, Model, ResolvedDay } from '../../engine/types';
import { addDays, fmt12, fmtRange, isValidISO, WEEKDAY_NAMES, weekday } from '../../engine/time';
import { allCycleDays, cycleDayLabel, cycleDayOn } from '../../engine/cycles';
import { pickTemplate, resolveDate } from '../../engine/resolve';
import { resolveAllGroups, exceptionsList } from '../../engine/reports';
import { lunchUses } from '../../engine/validate';
import { cloneTemplate, uid } from '../../engine/edit';
import { TemplateEditor } from '../TemplateEditor';
import { Timeline, type TimelineColumn } from '../Timeline';
import { IssueList, ScaleControl, StatusPill } from '../common';
import { getTemplate, setTemplate, type TemplateRef } from '../store';

type Update = (f: (m: Model) => Model) => void;

// ======================================================= Canvas (master templates)
export function CanvasView({ model, update, scale, setScale }: { model: Model; update: Update; scale: number; setScale: (n: number) => void }) {
  const [groupId, setGroupId] = useState(model.groups[0]?.id ?? '');
  const groupTemplates = model.templates.filter((t) => t.groupId === groupId);
  const [tplId, setTplId] = useState(groupTemplates[0]?.id ?? '');
  const current = model.templates.find((t) => t.id === tplId && t.groupId === groupId) ?? groupTemplates[0];
  const ref: TemplateRef | null = current ? { type: 'master', id: current.id } : null;

  const newTemplate = async () => {
    const name = await askText('Name for the new day template (e.g. "Early release")', 'New day');
    if (!name) return;
    const t: DayTemplate = current
      ? { ...cloneTemplate(current, false), name, selector: { kind: 'manual' } }
      : { id: uid('tpl'), name, groupId, dayStart: 8 * 60, selector: { kind: 'default' }, blocks: [] };
    update((m) => ({ ...m, templates: [...m.templates, t] }));
    setTplId(t.id);
  };

  if (!model.groups.length) return <div className="panel"><p>Add a grade or team in <b>Setup</b> to begin.</p></div>;

  return (
    <div>
      {current && ref ? (
        <TemplateEditor key={current.id} model={model} template={current} scale={scale} setScale={setScale}
          onChange={(t) => update((m) => setTemplate(m, ref, t))}
          onModelChange={update}
          header={<>
            <label className="field inline"><span>Group</span>
              <select value={groupId} onChange={(e) => { setGroupId(e.target.value); setTplId(model.templates.find((t) => t.groupId === e.target.value)?.id ?? ''); }}>
                {model.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
              </select>
            </label>
            <label className="field inline"><span>Template</span>
              <select value={current.id} onChange={(e) => setTplId(e.target.value)}>
                {groupTemplates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            </label>
            <button className="small" onClick={newTemplate}>+ New / copy template</button>
          </>}
        />
      ) : (
        <div className="panel">
          <p>This group has no day template yet.</p>
          <button onClick={newTemplate}>Create a day template</button>
        </div>
      )}
    </div>
  );
}

// ======================================================= Today
export function TodayView({ model, update, date, setDate, scale, setScale }: {
  model: Model; update: Update; date: string; setDate: (d: string) => void; scale: number; setScale: (n: number) => void;
}) {
  const [editing, setEditing] = useState<TemplateRef | null>(null);
  const cycleDays = allCycleDays(model, date);
  const entry = model.calendar.find((c) => c.date === date);
  const { days, issues } = resolveAllGroups(model, date);
  const noSchool = entry && (entry.kind === 'holiday' || entry.kind === 'snow');

  const editingTpl = getTemplate(model, editing);
  if (editing && editingTpl) {
    const ov = editing.type === 'override' ? model.overrides.find((o) => o.id === editing.id) : undefined;
    return (
      <div>
        <div className="banner">
          Editing <b>{ov ? `date override for ${date}` : 'master template'}</b> — {ov ? 'changes apply to this date only; the recurring template is untouched.' : 'changes apply to every day that uses this template.'}
          <button onClick={() => setEditing(null)}>Done</button>
        </div>
        {ov && (
          <label className="field inline"><span>Override note</span>
            <input value={ov.note} onChange={(e) => update((m) => ({ ...m, overrides: m.overrides.map((o) => (o.id === ov.id ? { ...o, note: e.target.value } : o)) }))} />
          </label>
        )}
        <TemplateEditor model={model} template={editingTpl} cycleDays={cycleDays} date={date} scale={scale} setScale={setScale}
          onChange={(t) => update((m) => setTemplate(m, editing, t))} />
      </div>
    );
  }

  const columns: TimelineColumn[] = model.groups.map((g) => {
    const d = noSchool ? null : days.find((x) => x.groupId === g.id) ?? null;
    return {
      key: g.id, title: g.name,
      subtitle: d ? `${d.templateName}${d.isOverride ? ' (override)' : ''}` : undefined,
      badge: d?.isOverride ? 'exception' : undefined,
      day: d, emptyText: noSchool ? `No school — ${entry!.kind}` : 'No template',
    };
  });

  const setEntry = (patch: { kind?: CalendarKind | 'none'; note?: string; templateId?: string; cycleReset?: Record<string, number> }) => {
    update((m) => {
      const cur = m.calendar.find((c) => c.date === date);
      if (patch.kind === 'none') return { ...m, calendar: m.calendar.filter((c) => c.date !== date) };
      const next = { date, kind: 'special' as CalendarKind, note: '', ...(cur ?? {}), ...patch } as typeof m.calendar[number];
      if (!next.templateId) delete next.templateId;
      return { ...m, calendar: cur ? m.calendar.map((c) => (c.date === date ? next : c)) : [...m.calendar, next] };
    });
  };

  const makeOverride = (groupId: string) => {
    const { template } = pickTemplate(model, groupId, date, cycleDays);
    if (!template) return;
    const id = uid('ovr');
    const copy = cloneTemplate(template);
    copy.name = `${template.name} — ${date}`;
    update((m) => ({ ...m, overrides: [...m.overrides, { id, date, groupId, note: '', template: copy }] }));
    setEditing({ type: 'override', id });
  };

  return (
    <div className="today">
      <div className="toolbar">
        <button onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">◀</button>
        <input type="date" value={date} onChange={(e) => isValidISO(e.target.value) && setDate(e.target.value)} />
        <button onClick={() => setDate(addDays(date, 1))} aria-label="Next day">▶</button>
        <b>{WEEKDAY_NAMES[weekday(date)]}</b>
        {model.cycles.map((c) => {
          const r = cycleDayOn(c, model.calendar, date);
          return (
            <span key={c.id} className="pill pill-cycle" title={r.reason}>
              {c.name}: <b>{cycleDayLabel(c, r.day)}</b>{r.day == null ? ` (next: ${cycleDayLabel(c, r.nextDay)})` : ''}
            </span>
          );
        })}
        <StatusPill issues={issues} />
        <ScaleControl scale={scale} setScale={setScale} />
      </div>

      <div className="today-grid">
        <div className="canvas-wrap">
          <Timeline model={model} columns={columns} scale={scale} colWidth={model.groups.length > 3 ? 170 : 230} />
        </div>
        <aside className="editor-side">
          <div className="inspector">
            <h3>This date</h3>
            <div className="grid2">
              <label className="field"><span>Day type</span>
                <select value={entry?.kind ?? 'none'} onChange={(e) => setEntry({ kind: e.target.value as CalendarKind | 'none' })}>
                  <option value="none">Regular (no entry)</option>
                  <option value="instructional">Instructional (forced / make-up)</option>
                  <option value="special">Special schedule</option>
                  <option value="snow">Snow day</option>
                  <option value="holiday">Holiday</option>
                </select>
              </label>
              {entry && <label className="field"><span>Note</span><input value={entry.note} onChange={(e) => setEntry({ note: e.target.value })} /></label>}
            </div>
            {entry && (entry.kind === 'special' || entry.kind === 'instructional') && (
              <label className="field"><span>Use template (for groups that have it)</span>
                <select value={entry.templateId ?? ''} onChange={(e) => setEntry({ templateId: e.target.value || undefined })}>
                  <option value="">— normal selection —</option>
                  {model.templates.map((t) => <option key={t.id} value={t.id}>{model.groups.find((g) => g.id === t.groupId)?.name}: {t.name}</option>)}
                </select>
              </label>
            )}
            {entry && model.cycles.length > 0 && (
              <details>
                <summary>Rotation reset on this date</summary>
                {model.cycles.map((c) => (
                  <label key={c.id} className="field inline"><span>{c.name}</span>
                    <select value={entry.cycleReset?.[c.id] ?? ''} onChange={(e) => {
                      const r = { ...(entry.cycleReset ?? {}) };
                      if (e.target.value) r[c.id] = Number(e.target.value); else delete r[c.id];
                      setEntry({ cycleReset: r });
                    }}>
                      <option value="">no reset</option>
                      {Array.from({ length: c.length }, (_, i) => <option key={i} value={i + 1}>{cycleDayLabel(c, i + 1)}</option>)}
                    </select>
                  </label>
                ))}
              </details>
            )}
            <p className="muted small">Snow days and holidays follow each cycle's own pause/advance rule (Setup → Cycles).</p>

            <h4>Groups</h4>
            {model.groups.map((g) => {
              const ov = model.overrides.find((o) => o.date === date && o.groupId === g.id);
              const pick = pickTemplate(model, g.id, date, cycleDays);
              return (
                <div key={g.id} className="group-row">
                  <div><b>{g.name}</b> <span className="muted small">{pick.why}</span></div>
                  <div className="btn-row">
                    {ov ? (
                      <>
                        <button onClick={() => setEditing({ type: 'override', id: ov.id })}>Edit override</button>
                        <button className="danger" onClick={() => update((m) => ({ ...m, overrides: m.overrides.filter((o) => o.id !== ov.id) }))}>Revert to master</button>
                      </>
                    ) : (
                      <button disabled={!pick.template || !!noSchool} onClick={() => makeOverride(g.id)}>Change for this date only</button>
                    )}
                  </div>
                </div>
              );
            })}
            <IssueList model={model} issues={noSchool ? [] : issues} title="Conflicts today" />
            <h4>Exceptions calendar</h4>
            <ul className="exc">
              {exceptionsList(model).map((x, i) => (
                <li key={i}><button className="link" onClick={() => setDate(x.date)}>{x.date}</button> {x.what}</li>
              ))}
              {exceptionsList(model).length === 0 && <li className="muted small">None yet.</li>}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  );
}

// ======================================================= Compare grades
export function CompareView({ model, date, setDate, scale, setScale }: { model: Model; date: string; setDate: (d: string) => void; scale: number; setScale: (n: number) => void }) {
  const { days, issues } = resolveAllGroups(model, date);
  const columns: TimelineColumn[] = model.groups.map((g) => ({
    key: g.id, title: g.name, day: days.find((d) => d.groupId === g.id) ?? null,
    subtitle: days.find((d) => d.groupId === g.id)?.templateName,
  }));
  const cafeteria = buildCafeteriaColumn(model, days);
  if (cafeteria) columns.push(cafeteria);
  const crossIssues = issues.filter((i) => ['cafeteria-capacity', 'lunch-outside-window', 'teacher-unavailable'].includes(i.rule));
  return (
    <div>
      <div className="toolbar">
        <button onClick={() => setDate(addDays(date, -1))}>◀</button>
        <input type="date" value={date} onChange={(e) => isValidISO(e.target.value) && setDate(e.target.value)} />
        <button onClick={() => setDate(addDays(date, 1))}>▶</button>
        <StatusPill issues={issues} />
        <ScaleControl scale={scale} setScale={setScale} />
        <span className="muted small">Cafeteria capacity: {model.settings.cafeteriaCapacity ?? 'unlimited'} group(s) at once · windows: {model.settings.cafeteriaWindows.map((w) => fmtRange(w.start, w.end)).join(', ') || 'none set'}</span>
      </div>
      <div className="today-grid">
        <div className="canvas-wrap"><Timeline model={model} columns={columns} scale={scale} colWidth={170} showAudiences /></div>
        <aside className="editor-side"><div className="inspector">
          <IssueList model={model} issues={crossIssues} title="Shared-resource conflicts" empty="No cafeteria or teacher conflicts on this date." />
          <IssueList model={model} issues={issues.filter((i) => !crossIssues.includes(i))} title="Other issues" />
        </div></aside>
      </div>
    </div>
  );
}

function buildCafeteriaColumn(model: Model, days: ResolvedDay[]): TimelineColumn | null {
  const uses = days.flatMap(lunchUses);
  if (!uses.length && !model.settings.cafeteriaWindows.length) return null;
  // Build a synthetic day: windows as blocks, lunches as children with audience = group
  const blocks: ResolvedDay['blocks'] = model.settings.cafeteriaWindows.map((w) => ({
    id: w.id, label: w.label || 'Cafeteria window', kind: 'custom', start: w.start, end: w.end, passingBefore: 0, locked: false, classId: null,
    children: [], netMinutes: 0, netByAudience: {}, segmentsByAudience: {},
  }));
  const holder = blocks[0] ?? {
    id: 'caf', label: 'Lunches', kind: 'custom' as const, start: Math.min(...uses.map((u) => u.start)), end: Math.max(...uses.map((u) => u.end)),
    passingBefore: 0, locked: false, classId: null, children: [], netMinutes: 0, netByAudience: {}, segmentsByAudience: {},
  };
  if (!blocks.length) blocks.push(holder);
  for (const u of uses) {
    const host = blocks.find((b) => u.start >= b.start && u.start < b.end) ?? holder;
    host.children.push({ id: `${u.groupId}-${u.blockId}-${u.start}`, label: `${fmt12(u.start)}`, kind: 'lunch', start: u.start, end: u.end, audience: model.groups.find((g) => g.id === u.groupId)?.name ?? u.groupId });
  }
  return { key: 'cafeteria', title: 'Cafeteria', subtitle: 'lunch occupancy by group', day: { groupId: 'cafeteria', templateId: '', templateName: '', cycleDays: {}, isOverride: false, dayStart: Math.min(...blocks.map((b) => b.start)), blocks, overlays: [], issues: [] } };
}

export function groupDayFor(model: Model, groupId: string, date: string) {
  return resolveDate(model, groupId, date);
}
