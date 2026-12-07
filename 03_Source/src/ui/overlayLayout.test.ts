import { describe, expect, it } from 'vitest';
import { layoutOverlayTags, TAG_H } from './overlayLayout';

const y = (m: number) => (m - 480) * 2; // 8:00 at 0, 2 px per minute

describe('overlay label lane', () => {
  it('puts each tag level with its band when there is room', () => {
    const { tags, bars } = layoutOverlayTags([{ start: 480, end: 500 }, { start: 600, end: 615 }], y);
    expect(tags).toEqual([{ tagTop: 0, bar: 0 }, { tagTop: 240, bar: 0 }]);
    expect(bars).toBe(1);
  });

  it('pushes a tag down so it never overlaps the one above (input order kept)', () => {
    // second band starts 5 min (10 px) after the first: its tag must clear the first tag
    const { tags } = layoutOverlayTags([{ start: 485, end: 500 }, { start: 480, end: 490 }], y);
    expect(tags[1].tagTop).toBe(0);
    expect(tags[0].tagTop).toBe(TAG_H + 2);
  });

  it('gives overlapping bands separate bar slots and reuses a slot once free', () => {
    const { tags, bars } = layoutOverlayTags(
      [{ start: 480, end: 520 }, { start: 500, end: 530 }, { start: 525, end: 540 }], y);
    expect(tags.map((t) => t.bar)).toEqual([0, 1, 0]);
    expect(bars).toBe(2);
  });
});
