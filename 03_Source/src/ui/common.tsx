import type { ReactNode } from 'react';
import type { Model, Severity, ValidationIssue } from '../engine/types';

const ICON: Record<Severity, string> = { error: '⛔', warning: '⚠️', info: 'ℹ️' };

export function IssueList({ model, issues, title, onPick, empty }: {
  model: Model; issues: ValidationIssue[]; title?: string; onPick?: (i: ValidationIssue) => void; empty?: string;
}) {
  const sorted = [...issues].sort((a, b) => rank(a.severity) - rank(b.severity));
  return (
    <div className="issues">
      {title && <h4>{title} {issues.length > 0 && <span className="muted">({issues.length})</span>}</h4>}
      {issues.length === 0 && <p className="muted small">{empty ?? 'No conflicts.'}</p>}
      <ul>
        {sorted.map((i, k) => (
          <li key={k} className={`issue sev-${i.severity}`} onClick={() => onPick?.(i)} style={{ cursor: onPick ? 'pointer' : undefined }}>
            <div><span aria-label={i.severity}>{ICON[i.severity]}</span> {i.message}</div>
            <div className="issue-meta">
              <span>rule: {i.rule}</span>
              {i.date && <span>date: {i.date}</span>}
              {i.groupId && <span>group: {model.groups.find((g) => g.id === i.groupId)?.name ?? i.groupId}</span>}
              {i.actual && <span>actual: {i.actual}</span>}
              {i.expected && <span>expected: {i.expected}</span>}
            </div>
            {i.fixes && i.fixes.length > 0 && <div className="issue-fix">Options: {i.fixes.join(' · ')}</div>}
          </li>
        ))}
      </ul>
    </div>
  );
}

function rank(s: Severity) {
  return s === 'error' ? 0 : s === 'warning' ? 1 : 2;
}

export function summarize(issues: ValidationIssue[]) {
  const e = issues.filter((i) => i.severity === 'error').length;
  const w = issues.filter((i) => i.severity === 'warning').length;
  return { e, w, valid: e === 0 };
}

export function StatusPill({ issues }: { issues: ValidationIssue[] }) {
  const { e, w } = summarize(issues);
  if (e) return <span className="pill pill-err">Invalid draft · {e} error{e > 1 ? 's' : ''}{w ? `, ${w} warning${w > 1 ? 's' : ''}` : ''}</span>;
  if (w) return <span className="pill pill-warn">Valid with {w} warning{w > 1 ? 's' : ''}</span>;
  return <span className="pill pill-ok">Valid</span>;
}

export function Modal({ title, children, onClose, wide }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean }) {
  return (
    <div className="modal-back" onClick={onClose}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="modal-head"><h3>{title}</h3><button onClick={onClose} aria-label="Close">✕</button></div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function ScaleControl({ scale, setScale }: { scale: number; setScale: (n: number) => void }) {
  return (
    <label className="field inline">
      <span>Zoom</span>
      <input type="range" min={0.6} max={4} step={0.1} value={scale} onChange={(e) => setScale(Number(e.target.value))} aria-label="Pixels per minute" />
      <span className="muted small">{scale.toFixed(1)} px/min</span>
    </label>
  );
}
