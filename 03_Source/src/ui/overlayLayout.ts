// Pure placement of overlay labels in a timeline column's label lane (no React, unit tested).

/** Width of the label lane added to the right of a column that shows overlays. */
export const OVERLAY_LANE = 76;
/** Height reserved for one tag: two lines of 10px text plus padding. */
export const TAG_H = 26;
/** Width of an overlay's colored bar in the lane. */
export const BAR_W = 4;

/**
 * Each tag starts level with its band and is pushed down just enough not to overlap the tag
 * above it. Bands that overlap in time get side-by-side bar slots.
 * `y` converts minutes to pixels. Results are in the same order as `overlays`.
 */
export function layoutOverlayTags(overlays: { start: number; end: number }[], y: (m: number) => number) {
  const order = overlays.map((_, i) => i).sort((a, b) => overlays[a].start - overlays[b].start || overlays[a].end - overlays[b].end);
  const tags: { tagTop: number; bar: number }[] = overlays.map(() => ({ tagTop: 0, bar: 0 }));
  let lastBottom = -Infinity;
  const barEnds: number[] = []; // end minute of the latest band in each bar slot
  for (const i of order) {
    const o = overlays[i];
    const tagTop = Math.max(y(o.start), lastBottom + 2);
    lastBottom = tagTop + TAG_H;
    let bar = barEnds.findIndex((e) => e <= o.start);
    if (bar < 0) { bar = barEnds.length; barEnds.push(o.end); } else barEnds[bar] = o.end;
    tags[i] = { tagTop, bar };
  }
  return { tags, bars: Math.max(1, barEnds.length) };
}
