import { createContext, useContext, useEffect, useRef, useState } from 'react';

/** App-wide switch for overlay bands (header checkbox). */
export const OverlayVisibility = createContext(true);
import type { BlockKind, Model, ResolvedBlock, ResolvedDay, ResolvedOverlay, Severity } from '../engine/types';
import { fmt12, fmtRange, parseTime } from '../engine/time';
import { identityStyle, Emblem } from './Identity';
import { BAR_W, OVERLAY_LANE, layoutOverlayTags } from './overlayLayout';

export const KIND_COLORS: Record<BlockKind, string> = {
  class: '#eef1f6', homeroom: '#e3e3e3', lunch: '#d9d9d9', prep: '#cfcfcf', win: '#d9d2f0', recess: '#d7ecd2',
  meeting: '#f2dfc4', breakfast: '#fbe3b0', special: '#d6e7f5', passing: '#f4f4f4', arrival: '#ffffff', dismissal: '#ffffff', duty: '#e9d3d3', custom: '#f0eadf',
};

export interface TimelineColumn {
  key: string;
  title: string;
  subtitle?: string;
  day: ResolvedDay | null;
  editable?: boolean;
  badge?: string;
  emptyText?: string;
}

interface Props {
  model: Model;
  columns: TimelineColumn[];
  scale: number; // px per minute
  selected?: { col: string; blockId: string } | null;
  onSelect?: (col: string, blockId: string | null) => void;
  onResizeCommit?: (col: string, blockId: string, duration: number) => void;
  onMoveCommit?: (col: string, blockId: string, toIndex: number) => void;
  /** Full-cycle editing: dropping a block on another one swaps their classes across the whole cycle instead of reordering slots. */
  swapMode?: boolean;
  onSwapCommit?: (col: string, blockId: string, targetId: string) => void;
  severityByBlock?: Record<string, Severity>;
  colWidth?: number;
  showAudiences?: boolean;
  /** draw overlay bands (breakfast, lunch waves, recess…) */
  showOverlays?: boolean;
  /** inline editing (rename / type times) */
  editing?: { col: string; blockId: string; field: 'label' | 'time' } | null;
  onStartEdit?: (col: string, blockId: string, field: 'label' | 'time') => void;
  onRename?: (col: string, blockId: string, label: string) => void;
  onSetTimes?: (col: string, blockId: string, start: number, end: number) => void;
  onEndEdit?: () => void;
}

function range(columns: TimelineColumn[]): [number, number] {
  let lo = Infinity, hi = -Infinity;
  for (const c of columns) {
    if (!c.day) continue;
    lo = Math.min(lo, c.day.dayStart);
    if (c.day.dayEnd != null) hi = Math.max(hi, c.day.dayEnd);
    for (const b of c.day.blocks) {
      lo = Math.min(lo, b.start);
      hi = Math.max(hi, b.end);
      for (const k of b.children) { lo = Math.min(lo, k.start); hi = Math.max(hi, k.end); }
    }
    for (const o of c.day.overlays ?? []) { lo = Math.min(lo, o.start); hi = Math.max(hi, o.end + 20); }
  }
  if (!Number.isFinite(lo)) return [8 * 60, 15 * 60];
  return [Math.floor((lo - 5) / 15) * 15, Math.ceil((hi + 10) / 15) * 15];
}

export function Timeline(p: Props) {
  const overlaysOn = useContext(OverlayVisibility) && p.showOverlays !== false;
  const [lo, hi] = range(p.columns);
  const height = (hi - lo) * p.scale;
  const y = (m: number) => (m - lo) * p.scale;
  const tickStep = p.scale >= 2.2 ? 15 : p.scale >= 1.1 ? 30 : 60;

  const [drag, setDrag] = useState<null | { col: string; id: string; mode: 'resize' | 'move'; y0: number; dur0: number; dy: number; moved: boolean; fine: boolean }>(null);
  const dragRef = useRef(drag);
  dragRef.current = drag;

  useEffect(() => {
    if (!drag) return;
    const onMove = (e: PointerEvent) => {
      const d = dragRef.current!;
      const dy = e.clientY - d.y0;
      setDrag({ ...d, dy, fine: e.shiftKey, moved: d.moved || Math.abs(dy) > 4 });
    };
    const onUp = (e: PointerEvent) => {
      const d = dragRef.current!;
      setDrag(null);
      if (!d.moved) return;
      const col = p.columns.find((c) => c.key === d.col);
      if (!col?.day) return;
      if (d.mode === 'resize') {
        p.onResizeCommit?.(d.col, d.id, d.dur0 + resizeDelta({ ...d, fine: e.shiftKey }));
      } else {
        if (p.swapMode) {
          const target = swapTarget(col.day.blocks, d);
          if (target) p.onSwapCommit?.(d.col, d.id, target.id);
          return;
        }
        const idx = dropIndex(col.day.blocks, d);
        const from = col.day.blocks.findIndex((x) => x.id === d.id);
        if (idx !== from) p.onMoveCommit?.(d.col, d.id, idx);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp, { once: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [drag?.id, drag?.mode]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Snapped minutes added by a resize drag (never below a 1-minute block). */
  const resizeDelta = (d: { dy: number; dur0: number; fine: boolean }) => {
    const snap = d.fine ? 1 : 5;
    return Math.max(1 - d.dur0, Math.round(d.dy / p.scale / snap) * snap);
  };
  /** Index the dragged block would take among the other blocks (by its center). */
  const dropIndex = (blocks: ResolvedBlock[], d: { id: string; dy: number }) => {
    const b = blocks.find((x) => x.id === d.id)!;
    const centerY = y((b.start + b.end) / 2) + d.dy;
    const others = blocks.filter((x) => x.id !== d.id);
    const idx = others.findIndex((x) => y((x.start + x.end) / 2) > centerY);
    return idx < 0 ? others.length : idx;
  };

  /** In swap mode: the other block under the dragged block's center, if any. */
  const swapTarget = (blocks: ResolvedBlock[], d: { id: string; dy: number }) => {
    const b = blocks.find((x) => x.id === d.id)!;
    const centerY = y((b.start + b.end) / 2) + d.dy;
    return blocks.find((x) => x.id !== d.id && x.end > x.start && y(x.start) <= centerY && centerY < y(x.end)) ?? null;
  };

  const ticks: number[] = [];
  for (let t = Math.ceil(lo / tickStep) * tickStep; t <= hi; t += tickStep) ticks.push(t);
  const colW = p.colWidth ?? 190;
  const shownOverlays = (c: TimelineColumn): ResolvedOverlay[] => (overlaysOn ? c.day?.overlays?.filter((o) => o.visible) ?? [] : []);
  const laneOf = (c: TimelineColumn) => (shownOverlays(c).length ? OVERLAY_LANE : 0);

  return (
    <div className="timeline" role="group" aria-label="Schedule timeline">
      <div className="tl-head">
        <div className="tl-ruler-head" />
        {p.columns.map((c) => (
          <div key={c.key} className="tl-col-head" style={{ width: colW + laneOf(c) }}>
            <div className="tl-col-title">{c.title}{c.badge && <span className="pill pill-warn">{c.badge}</span>}</div>
            {c.subtitle && <div className="tl-col-sub">{c.subtitle}</div>}
          </div>
        ))}
      </div>
      <div className="tl-body" style={{ height }}>
        <div className="tl-ruler" style={{ height }}>
          {ticks.map((t) => (
            <div key={t} className={`tl-tick ${t % 60 === 0 ? 'hour' : ''}`} style={{ top: y(t) }}>
              <span>{fmt12(t)}</span>
            </div>
          ))}
        </div>
        {p.columns.map((c) => (
          <div key={c.key} className={`tl-col ${laneOf(c) ? 'has-lane' : ''}`} style={{ width: colW + laneOf(c), height, ['--lane' as string]: `${laneOf(c)}px` }}
            onClick={(e) => { if (e.target === e.currentTarget) p.onSelect?.(c.key, null); }}>
            {ticks.map((t) => <div key={t} className={`tl-grid ${t % 60 === 0 ? 'hour' : ''}`} style={{ top: y(t) }} />)}
            {!c.day && <div className="tl-empty">{c.emptyText ?? 'No school'}</div>}
            {c.day?.dayEnd != null && (
              <div className="tl-hardstop" style={{ top: y(c.day.dayEnd) }} title={`Hard stop ${fmt12(c.day.dayEnd)}`}>
                <span>hard stop {fmt12(c.day.dayEnd)}</span>
              </div>
            )}
            {(() => {
              // Overlay bands tint the blocks they cover; their labels live in a lane to the right so
              // they never hide block names, times or nested activities.
              const ovs = shownOverlays(c);
              if (!ovs.length) return null;
              const { tags } = layoutOverlayTags(ovs, y);
              return ovs.map((o, i) => {
                const tip = `${o.label} ${fmtRange(o.start, o.end)}${o.reducesInstruction ? ' · removes instruction time' : ' · overlaps, instruction unchanged'}${o.note ? ` · ${o.note}` : ''}`;
                const top = y(o.start);
                const bh = Math.max(2, (o.end - o.start) * p.scale);
                const style = { ['--ov' as string]: o.color };
                return (
                  <div key={o.id} className="tl-overlay-set" style={style}>
                    <div className={`tl-overlay ${o.reducesInstruction ? 'cuts' : ''}`} style={{ top, height: bh }} title={tip} />
                    <div className="tl-overlay-bar" style={{ top, height: bh, left: `calc(100% - var(--lane) + ${2 + tags[i].bar * (BAR_W + 1)}px)` }} title={tip} />
                    <div className="tl-overlay-tag" title={tip}
                      style={{ top: tags[i].tagTop, left: `calc(100% - var(--lane) + ${4 + (tags[i].bar + 1) * (BAR_W + 1)}px)` }}>
                      <b>{o.label}</b>
                      <span>{fmtRange(o.start, o.end)}</span>
                    </div>
                  </div>
                );
              });
            })()}
            {(() => {
              // Live drag preview. A resize pushes the following blocks up to the next locked block
              // (locked blocks never move, matching layoutBlocks); a move shows where the block will land.
              const d = drag && drag.col === c.key && drag.moved ? drag : null;
              if (!d || !c.day) return null;
              const blocks = c.day.blocks;
              const i = blocks.findIndex((x) => x.id === d.id);
              if (i < 0) return null;
              const b = blocks[i];
              if (d.mode === 'resize') {
                const delta = resizeDelta(d);
                const end = b.end + delta;
                const L = blocks.findIndex((x, j) => j > i && x.locked);
                const lock = L > 0 ? blocks[L] : null;
                const clash = !!lock && blocks[L - 1].end + delta + lock.passingBefore > lock.start;
                return (
                  <div className={`tl-drag-readout ${clash ? 'bad' : ''}`} style={{ top: y(end) + 2 }} role="status">
                    ends {fmt12(end)} · {b.end - b.start + delta} min ({delta >= 0 ? '+' : '−'}{Math.abs(delta)})
                    {clash ? ` · runs into locked "${lock!.label}"` : ''}
                  </div>
                );
              }
              if (p.swapMode) {
                const target = swapTarget(blocks, d);
                if (!target) return null;
                return (
                  <div className="tl-swap-target" style={{ top: y(target.start), height: (target.end - target.start) * p.scale }} role="status">
                    <span>Swap {blockTitle(p.model, b)} ↔ {blockTitle(p.model, target)} on every day</span>
                  </div>
                );
              }
              const idx = dropIndex(blocks, d);
              if (idx === i) return null;
              const others = blocks.filter((x) => x.id !== d.id);
              const at = idx === 0 ? others[0].start - others[0].passingBefore : others[idx - 1].end;
              return (
                <div className="tl-drop-line" style={{ top: y(at) - 1 }} role="status">
                  <span>{idx === 0 ? 'move to start' : `after ${blockTitle(p.model, others[idx - 1])}`}</span>
                </div>
              );
            })()}
            {c.day?.blocks.map((b, i) => {
              const prevEnd = i > 0 ? c.day!.blocks[i - 1].end : null;
              const inCol = drag && drag.col === c.key && drag.moved ? drag : null;
              const isDragging = !!inCol && inCol.id === b.id;
              let top = y(b.start);
              let h = (b.end - b.start) * p.scale;
              let shift = 0;
              if (inCol && inCol.mode === 'resize') {
                const di = c.day!.blocks.findIndex((x) => x.id === inCol.id);
                const delta = resizeDelta(inCol);
                if (isDragging) h = (b.end - b.start + delta) * p.scale;
                else if (i > di && !c.day!.blocks.slice(di + 1, i + 1).some((x) => x.locked)) shift = delta * p.scale;
              }
              top += shift;
              if (isDragging && inCol!.mode === 'move') top += inCol!.dy;
              const sel = p.selected?.col === c.key && p.selected.blockId === b.id;
              return (
                <BlockView key={b.id} model={p.model} b={b} top={top} h={h} scale={p.scale}
                  passingTop={prevEnd != null && b.passingBefore > 0 ? y(b.start - b.passingBefore) + shift : null}
                  shifted={shift !== 0}
                  selected={sel} severity={p.severityByBlock?.[b.id]} dragging={isDragging}
                  editable={!!c.editable} showAudiences={p.showAudiences !== false}
                  editing={p.editing && p.editing.col === c.key && p.editing.blockId === b.id ? p.editing.field : null}
                  onStartEdit={(f) => c.editable && p.onStartEdit?.(c.key, b.id, f)}
                  onRename={(label) => { p.onRename?.(c.key, b.id, label); p.onEndEdit?.(); }}
                  onSetTimes={(s, e) => { p.onSetTimes?.(c.key, b.id, s, e); p.onEndEdit?.(); }}
                  onCancelEdit={() => p.onEndEdit?.()}
                  onSelect={() => p.onSelect?.(c.key, b.id)}
                  onStartDrag={(mode, e) => {
                    if (!c.editable) return;
                    e.preventDefault();
                    p.onSelect?.(c.key, b.id);
                    setDrag({ col: c.key, id: b.id, mode, y0: e.clientY, dur0: b.end - b.start, dy: 0, moved: false, fine: e.shiftKey });
                  }}
                />
              );
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function BlockView(props: {
  model: Model; b: ResolvedBlock; top: number; h: number; scale: number; passingTop: number | null;
  selected: boolean; severity?: Severity; dragging: boolean; editable: boolean; showAudiences: boolean;
  shifted?: boolean;
  editing: 'label' | 'time' | null;
  onStartEdit: (f: 'label' | 'time') => void;
  onRename: (label: string) => void;
  onSetTimes: (start: number, end: number) => void;
  onCancelEdit: () => void;
  onSelect: () => void; onStartDrag: (mode: 'resize' | 'move', e: React.PointerEvent) => void;
}) {
  const { model, b, top, h, scale } = props;
  const cls = b.classId ? model.classes.find((c) => c.id === b.classId) : undefined;
  const title = blockTitle(model, b);
  const dur = b.end - b.start;
  const tip = `${title} (${b.label}) ${fmtRange(b.start, b.end)} · ${dur} min${b.netMinutes > 0 && b.netMinutes !== dur ? ` · ${b.netMinutes} min instruction` : ''}${b.note ? ` · ${b.note}` : ''}`;

  if (dur === 0) {
    return (
      <div className={`tl-marker ${props.selected ? 'sel' : ''}`} style={{ top }} title={tip}
        onClick={(e) => { e.stopPropagation(); props.onSelect(); }}
        onFocus={props.onSelect}
        onPointerDown={(e) => props.onStartDrag('move', e)}
        tabIndex={0} role="button" aria-label={tip}>
        {props.editing === 'label' ? (
          <span className="tl-edit-wrap"><InlineText initial={b.label} onCommit={props.onRename} onCancel={props.onCancelEdit} /></span>
        ) : props.editing === 'time' ? (
          <span className="tl-edit-wrap"><TimeEditor start={b.start} end={b.end} single onCommit={props.onSetTimes} onCancel={props.onCancelEdit} /></span>
        ) : (
          <span>
            <span className="tl-time-click" onDoubleClick={(e) => { e.stopPropagation(); props.onStartEdit('time'); }} title="Double-click (or T) to change the time">{fmt12(b.start)}</span>{' '}
            <span onDoubleClick={(e) => { e.stopPropagation(); props.onStartEdit('label'); }} title="Double-click (or F2) to rename">{title}</span>{b.locked ? ' 🔒' : ''}
          </span>
        )}
      </div>
    );
  }

  const style = cls ? identityStyle(cls.appearance) : { background: KIND_COLORS[b.kind], color: '#141414' };
  const compact = h < 34;
  const tiny = h < 18;
  const audiences = Array.from(new Set(b.children.map((c) => c.audience ?? '')));
  const lanes = props.showAudiences && audiences.length > 1 ? audiences : null;

  return (
    <>
      {props.passingTop != null && (
        <div className="tl-passing" style={{ top: props.passingTop, height: b.passingBefore * scale }} title={`${b.passingBefore} min passing`}>
          {b.passingBefore * scale >= 10 && <span>{b.passingBefore}′</span>}
        </div>
      )}
      <div
        className={`tl-block kind-${b.kind} ${props.selected ? 'sel' : ''} ${props.dragging ? 'dragging' : ''} ${props.shifted ? 'shifted' : ''} ${props.severity ? `sev-${props.severity}` : ''}`}
        style={{ top, height: h, ...style }}
        title={tip}
        tabIndex={0}
        role="button"
        aria-label={tip}
        onClick={(e) => { e.stopPropagation(); props.onSelect(); }}
        onFocus={props.onSelect}
        onPointerDown={(e) => { if ((e.target as HTMLElement).dataset.handle || (e.target as HTMLElement).closest('.tl-edit-wrap')) return; props.onStartDrag('move', e); }}
      >
        {cls && !cls.appearance.colorOnly && cls.appearance.icon !== 'none' && !tiny && (
          <span className="tl-emblem"><Emblem icon={cls.appearance.icon} size={Math.min(22, Math.max(12, h / 3))} color={cls.appearance.secondary} /></span>
        )}
        <div className={`tl-label ${compact ? 'compact' : ''}`}>
          {props.editing === 'label' ? (
            <span className="tl-edit-wrap"><InlineText initial={b.label} onCommit={props.onRename} onCancel={props.onCancelEdit}
              hint={cls ? `slot label (class "${cls.name}" is renamed on the Classes tab)` : undefined} /></span>
          ) : props.editing === 'time' ? (
            <span className="tl-edit-wrap"><TimeEditor start={b.start} end={b.end} onCommit={props.onSetTimes} onCancel={props.onCancelEdit} /></span>
          ) : (
            <span className="label-chip">
              <b onDoubleClick={(e) => { e.stopPropagation(); props.onStartEdit('label'); }} title="Double-click (or F2) to rename">{title}</b>
              {!tiny && <span className="tl-time tl-time-click" onDoubleClick={(e) => { e.stopPropagation(); props.onStartEdit('time'); }}
                title="Double-click (or T) to type new start/end times"> {fmtRange(b.start, b.end)}</span>}
              {b.locked && <span title="Locked (hard anchor)"> 🔒</span>}
            </span>
          )}
          {!compact && (
            <span className="label-chip sub">
              {dur} min{b.netMinutes > 0 && b.netMinutes !== dur ? ` · ${b.netMinutes} instr.` : ''}{cls && b.label !== title ? ` · ${b.label}` : ''}
            </span>
          )}
          {!compact && b.note && <span className="label-chip sub note">{b.note}</span>}
        </div>
        {b.children.map((k) => {
          const laneIdx = lanes ? lanes.indexOf(k.audience ?? '') : 0;
          const laneW = lanes ? 100 / lanes.length : 100;
          const kh = (k.end - k.start) * scale;
          const kcls = k.classId ? model.classes.find((c) => c.id === k.classId) : undefined;
          return (
            <div key={k.id} className={`tl-child kind-${k.kind}`}
              style={{
                top: (k.start - b.start) * scale, height: kh,
                left: `calc(42% + ${laneIdx * laneW * 0.56}%)`, width: `calc(${laneW * 0.56}% - 3px)`,
                ...(kcls ? identityStyle(kcls.appearance) : {}),
              }}
              title={`${k.label}${k.audience ? ` (${k.audience})` : ''} ${fmtRange(k.start, k.end)}`}>
              {kh >= 14 && <span className="label-chip">{k.audience && k.audience !== k.label ? `${k.audience}: ` : ''}{k.label} {fmtRange(k.start, k.end)}</span>}
            </div>
          );
        })}
        {props.editable && <div className="tl-handle" data-handle="1" onPointerDown={(e) => props.onStartDrag('resize', e)} title="Drag to resize (Shift = 1-minute steps)" />}
      </div>
    </>
  );
}

// ---------------------------------------------------------------- inline editors
function stop(e: React.SyntheticEvent) {
  e.stopPropagation();
}

function InlineText({ initial, onCommit, onCancel, hint }: { initial: string; onCommit: (v: string) => void; onCancel: () => void; hint?: string }) {
  const [v, setV] = useState(initial);
  const done = useRef(false);
  const commit = () => {
    if (done.current) return;
    done.current = true;
    const t = v.trim();
    if (t && t !== initial) onCommit(t); else onCancel();
  };
  return (
    <span className="tl-edit" onPointerDown={stop} onClick={stop}>
      <input autoFocus value={v} aria-label="Block name" onFocus={(e) => e.target.select()}
        onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') { done.current = true; onCancel(); }
        }}
        onBlur={commit} />
      {hint && <span className="tl-edit-hint">{hint}</span>}
    </span>
  );
}

function TimeEditor({ start, end, single, onCommit, onCancel }: {
  start: number; end: number; single?: boolean; onCommit: (s: number, e: number) => void; onCancel: () => void;
}) {
  const [s, setS] = useState(fmt12(start));
  const [e, setE] = useState(fmt12(end));
  const [err, setErr] = useState('');
  const wrap = useRef<HTMLSpanElement>(null);
  const done = useRef(false);
  // Times are typed the way schools print them ("1:20" = afternoon); "13:20" or "1:20 pm" also work.
  const read = (txt: string, ref: number) => {
    const v = parseTime(txt, true);
    if (v == null) return null;
    // keep morning/afternoon close to the original when ambiguous (e.g. 12:xx)
    return Math.abs(v - ref) > 12 * 60 ? v - 12 * 60 : v;
  };
  const commit = () => {
    if (done.current) return;
    const ns = read(s, start);
    const ne = single ? ns : read(e, end);
    if (ns == null || ne == null) { setErr('Use h:mm, e.g. 9:10 or 1:20'); return; }
    if (ne < ns) { setErr('End must be after start'); return; }
    done.current = true;
    if (ns === start && ne === end) onCancel(); else onCommit(ns, ne);
  };
  const key = (ev: React.KeyboardEvent) => {
    ev.stopPropagation();
    if (ev.key === 'Enter') commit();
    if (ev.key === 'Escape') { done.current = true; onCancel(); }
  };
  return (
    <span className="tl-edit time" ref={wrap} onPointerDown={stop} onClick={stop}
      onBlur={(ev) => { if (!wrap.current?.contains(ev.relatedTarget as Node)) commit(); }}>
      <input autoFocus value={s} size={5} aria-label="Start time" onFocus={(ev) => ev.target.select()} onChange={(ev) => { setS(ev.target.value); setErr(''); }} onKeyDown={key} />
      {!single && <>–<input value={e} size={5} aria-label="End time" onFocus={(ev) => ev.target.select()} onChange={(ev) => { setE(ev.target.value); setErr(''); }} onKeyDown={key} /></>}
      {err && <span className="tl-edit-err">{err}</span>}
    </span>
  );
}

/** Name shown on a block: its class name when it has one, otherwise the slot label. */
function blockTitle(model: Model, b: ResolvedBlock): string {
  return (b.classId ? model.classes.find((c) => c.id === b.classId)?.name : undefined) ?? b.label;
}
