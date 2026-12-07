import type { CSSProperties } from 'react';
import type { Appearance, IconKind } from '../engine/types';
import { patternCSS, readableText } from '../engine/appearance';

/** Original, generic geometric emblems. */
export function Emblem({ icon, size = 16, color = '#141414' }: { icon: IconKind; size?: number; color?: string }) {
  if (icon === 'none') return null;
  const c = color;
  const common = { width: size, height: size, viewBox: '0 0 20 20', 'aria-hidden': true } as const;
  switch (icon) {
    case 'circle': return <svg {...common}><circle cx="10" cy="10" r="7" fill={c} /></svg>;
    case 'square': return <svg {...common}><rect x="3.5" y="3.5" width="13" height="13" fill={c} /></svg>;
    case 'triangle': return <svg {...common}><path d="M10 2.5 18 17H2z" fill={c} /></svg>;
    case 'diamond': return <svg {...common}><path d="M10 1.5 18.5 10 10 18.5 1.5 10z" fill={c} /></svg>;
    case 'hexagon': return <svg {...common}><path d="M5.5 2.5h9L19 10l-4.5 7.5h-9L1 10z" fill={c} /></svg>;
    case 'star': return <svg {...common}><path d="m10 1.5 2.6 5.6 6.1.7-4.5 4.2 1.2 6L10 15l-5.4 3 1.2-6L1.3 7.8l6.1-.7z" fill={c} /></svg>;
    case 'ring': return <svg {...common}><circle cx="10" cy="10" r="6.5" fill="none" stroke={c} strokeWidth="3" /></svg>;
    case 'chevron': return <svg {...common}><path d="M2 5l8 6 8-6v5l-8 6-8-6z" fill={c} /></svg>;
    case 'cross': return <svg {...common}><path d="M7.5 2h5v5.5H18v5h-5.5V18h-5v-5.5H2v-5h5.5z" fill={c} /></svg>;
    case 'bolt': return <svg {...common}><path d="M11.5 1 3.5 11.5h5L7.5 19l9-11h-5.5z" fill={c} /></svg>;
  }
}

/** Background + text styles for a block rendered with a class identity. */
export function identityStyle(a: Appearance | undefined, fallback = '#e6e6e6'): CSSProperties {
  if (!a) return { background: fallback, color: readableText(fallback) };
  if (a.placement === 'full' || a.colorOnly) return { background: patternCSS(a), color: readableText(a.primary) };
  const band = patternCSS({ ...a, placement: 'full' });
  const light = `${a.primary}`;
  if (a.placement === 'band-left') return { background: `linear-gradient(90deg, transparent 0 10px, ${light} 10px), ${band}`, color: readableText(a.primary) };
  if (a.placement === 'band-top') return { background: `linear-gradient(180deg, transparent 0 8px, ${light} 8px), ${band}`, color: readableText(a.primary) };
  // corner
  return { background: `linear-gradient(135deg, transparent 0 18px, ${light} 18px), ${band}`, color: readableText(a.primary) };
}

/** A small swatch/badge showing a class identity with a readable label. */
export function IdentityBadge({ a, label, big }: { a: Appearance; label: string; big?: boolean }) {
  const st = identityStyle(a);
  return (
    <span className={`badge ${big ? 'badge-big' : ''}`} style={st}>
      {!a.colorOnly && a.icon !== 'none' && (
        <span className="badge-emblem"><Emblem icon={a.icon} size={big ? 22 : 13} color={a.secondary} /></span>
      )}
      <span className="label-chip">{label}</span>
    </span>
  );
}
