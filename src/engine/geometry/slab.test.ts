import { describe, expect, it } from 'vitest';
import type { Pt } from '../types.ts';
import { decompose, type Region } from './slab.ts';
import { circle, pointInPolygon, signedArea } from './polygon.ts';

const area = (ps: Pt[][]) => ps.reduce((a, p) => a + signedArea(p), 0);
const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const rot = (pts: Pt[], deg: number, cx = 0, cy = 0): Pt[] => {
  const a = (deg * Math.PI) / 180;
  return pts.map(([x, y]) => [cx + (x - cx) * Math.cos(a) - (y - cy) * Math.sin(a), cy + (x - cx) * Math.sin(a) + (y - cy) * Math.cos(a)]);
};

function inRegion(r: Region, x: number, y: number): boolean {
  if ('poly' in r) return pointInPolygon(x, y, r.poly);
  if ('union' in r) return r.union.some((c) => inRegion(c, x, y));
  if ('inter' in r) return r.inter.every((c) => inRegion(c, x, y));
  return inRegion(r.diff[0], x, y) && !inRegion(r.diff[1], x, y);
}

/** Compare decomposition with direct membership at random points; also check pieces are disjoint. */
function checkSampled(r: Region, ext: number, n = 4000) {
  const pieces = decompose(r);
  let seed = 11;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (let k = 0; k < n; k++) {
    const x = (rnd() * 2 - 1) * ext;
    const y = (rnd() * 2 - 1) * ext;
    const e = inRegion(r, x, y);
    const clear = [[1e-6, 0], [-1e-6, 0], [0, 1e-6], [0, -1e-6]].every(([dx, dy]) => inRegion(r, x + dx, y + dy) === e);
    if (!clear) continue;
    const hits = pieces.filter((p) => pointInPolygon(x, y, p)).length;
    expect(hits, `(${x}, ${y})`).toBe(e ? 1 : 0);
  }
  for (const p of pieces) expect(signedArea(p)).toBeGreaterThan(0);
  return pieces;
}

describe('slab decomposition', () => {
  it('a convex polygon stays one piece with its own area', () => {
    const hex = circle(0, 0, 10, 6, 0.3);
    const pieces = decompose({ poly: hex });
    expect(pieces).toHaveLength(1);
    expect(area(pieces)).toBeCloseTo(signedArea(hex), 9);
  });

  it('hexagon minus disc minus rotated bars (crossing edges)', () => {
    const hex = circle(0, 0, 100, 6, Math.PI / 6);
    const disc = circle(0, 0, 70, 256);
    const bar1 = rot(box(-10, 40, 10, 120), 30);
    const bar2 = rot(box(-10, 40, 10, 120), -150);
    const r: Region = { diff: [{ poly: hex }, { union: [{ poly: disc }, { poly: bar1 }, { poly: bar2 }] }] };
    const pieces = checkSampled(r, 110);
    // area: hexagon - disc - bars outside disc (inclusion-exclusion via sampling is
    // covered above); pieces are few thanks to merging
    expect(pieces.length).toBeLessThan(20);
  });

  it('box minus a union of overlapping and touching polygons', () => {
    const r: Region = {
      diff: [
        { poly: box(-50, -50, 50, 50) },
        { union: [{ poly: box(-20, -20, 0, 20) }, { poly: box(0, -20, 20, 20) }, { poly: rot(box(-5, -60, 5, 60), 20) }, { poly: circle(30, 30, 25, 64) }] },
      ],
    };
    checkSampled(r, 60);
  });

  it('intersection and nested difference', () => {
    const r: Region = {
      inter: [
        { poly: circle(0, 0, 40, 128) },
        { diff: [{ poly: box(-30, -50, 30, 50) }, { diff: [{ poly: box(-10, -10, 10, 10) }, { poly: circle(0, 0, 5, 32) }] }] },
      ],
    };
    checkSampled(r, 50);
  });

  it('pieces share edges exactly (no gaps when summing areas)', () => {
    const hex = circle(0, 0, 100, 6);
    const disc = circle(0, 0, 60, 256);
    const pieces = decompose({ diff: [{ poly: hex }, { poly: disc }] });
    expect(area(pieces)).toBeCloseTo(signedArea(hex) - signedArea(disc), 6);
  });
});
