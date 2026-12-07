import type { Appearance, IconKind, PatternKind } from './types';

export const PATTERNS: PatternKind[] = ['solid', 'split', 'diagonal', 'stripes', 'dots', 'checker', 'cross', 'diamond'];
export const ICONS: IconKind[] = ['none', 'circle', 'square', 'triangle', 'diamond', 'hexagon', 'star', 'ring', 'chevron', 'cross', 'bolt'];

/** Soft, print-friendly palette pairs (primary, secondary). Original, generic. */
export const PALETTE: [string, string][] = [
  ['#e8999a', '#9b3d40'], // rose
  ['#f6c79d', '#a8612a'], // apricot
  ['#fde39a', '#9a7b14'], // butter
  ['#b8d9a8', '#3f7a33'], // sage
  ['#a8c4f0', '#2f5aa3'], // sky
  ['#b4a6d6', '#4f3d8a'], // lavender
  ['#9fd8d2', '#22706a'], // teal
  ['#e7b3d6', '#8a2f6c'], // orchid
  ['#d6c3a5', '#6e5432'], // sand
  ['#c9ced6', '#4a5160'], // slate
];

export function defaultAppearance(i: number): Appearance {
  const [primary, secondary] = PALETTE[((i % PALETTE.length) + PALETTE.length) % PALETTE.length];
  return {
    primary, secondary,
    pattern: 'solid',
    icon: 'none',
    placement: 'full',
    intensity: 0.35,
    colorOnly: true,
  };
}

/** Auto-assign distinct identities: rotate palette, then patterns, then icons. */
export function autoAppearance(i: number): Appearance {
  const base = defaultAppearance(i);
  const round = Math.floor(i / PALETTE.length);
  return {
    ...base,
    pattern: PATTERNS[(i + round) % PATTERNS.length],
    icon: ICONS[1 + (i % (ICONS.length - 1))],
    colorOnly: false,
  };
}

export const PRESETS: { name: string; a: Appearance }[] = [
  { name: 'Calm solid', a: { ...defaultAppearance(4) } },
  { name: 'Banner split', a: { ...defaultAppearance(0), pattern: 'split', icon: 'star', colorOnly: false, intensity: 0.5 } },
  { name: 'Diagonal sash', a: { ...defaultAppearance(3), pattern: 'diagonal', icon: 'hexagon', colorOnly: false, intensity: 0.45 } },
  { name: 'Striped guild', a: { ...defaultAppearance(5), pattern: 'stripes', icon: 'chevron', colorOnly: false, intensity: 0.4 } },
  { name: 'Dotted field', a: { ...defaultAppearance(6), pattern: 'dots', icon: 'ring', colorOnly: false, intensity: 0.5 } },
  { name: 'Checkered order', a: { ...defaultAppearance(2), pattern: 'checker', icon: 'square', colorOnly: false, intensity: 0.3 } },
  { name: 'Cross emblem', a: { ...defaultAppearance(1), pattern: 'cross', icon: 'cross', colorOnly: false, intensity: 0.45, placement: 'full' } },
  { name: 'Diamond crest', a: { ...defaultAppearance(7), pattern: 'diamond', icon: 'diamond', colorOnly: false, intensity: 0.4 } },
  { name: 'Side band', a: { ...defaultAppearance(8), pattern: 'stripes', icon: 'bolt', colorOnly: false, intensity: 0.7, placement: 'band-left' } },
];

function hexToRgb(hex: string): [number, number, number] {
  const h = hex.replace('#', '');
  const v = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const n = parseInt(v, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function readableText(bg: string): string {
  return luminance(bg) > 0.35 ? '#141414' : '#ffffff';
}

export function withAlpha(hex: string, a: number): string {
  const [r, g, b] = hexToRgb(hex);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`;
}

/** CSS background for a pattern layer. Pure function so it can be unit tested and printed. */
export function patternCSS(a: Appearance): string {
  const s = withAlpha(a.secondary, a.colorOnly ? 0 : a.intensity);
  const p = a.primary;
  if (a.colorOnly) return p;
  switch (a.pattern) {
    case 'solid':
      return p;
    case 'split':
      return `linear-gradient(90deg, ${p} 0 50%, ${s} 50% 100%), ${p}`;
    case 'diagonal':
      return `linear-gradient(135deg, ${p} 0 42%, ${s} 42% 58%, ${p} 58% 100%)`;
    case 'stripes':
      return `repeating-linear-gradient(45deg, ${s} 0 6px, transparent 6px 14px), ${p}`;
    case 'dots':
      return `radial-gradient(${s} 2.2px, transparent 2.6px) 0 0 / 12px 12px, ${p}`;
    case 'checker':
      return `conic-gradient(${s} 25%, transparent 0 50%, ${s} 0 75%, transparent 0) 0 0 / 16px 16px, ${p}`;
    case 'cross':
      return `linear-gradient(${s}, ${s}) center / 100% 22% no-repeat, linear-gradient(${s}, ${s}) center / 14% 100% no-repeat, ${p}`;
    case 'diamond':
      return `conic-gradient(from 45deg at 50% 50%, ${s} 0 25%, transparent 0 100%) 0 0 / 18px 18px, ${p}`;
  }
}
