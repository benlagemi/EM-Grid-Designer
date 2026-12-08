import { describe, expect, it } from 'vitest';
import { defaultSpec } from './spec.ts';
import { buildDesign, CELL } from './build.ts';
import { waferLayout } from './wafer.ts';
import { keepOutPolygon, markGeometry, markMid, markRects, placeRects } from './marks.ts';
import type { ProcessProfile } from './profile.ts';
import type { Pt } from './types.ts';
import { pointInPolygon, signedArea } from './geometry/polygon.ts';
import { rectMinusConvex, rectilinearDifference, type Rect } from './geometry/decompose.ts';
import profileJson from '../config/process-profile.json';

const profile = profileJson as unknown as ProcessProfile;
const P = profile.alignmentMarks;

const inRect = (r: Rect, x: number, y: number) => x > r[0] && x < r[2] && y > r[1] && y < r[3];
const area = (polys: Pt[][]) => polys.reduce((a, p) => a + Math.abs(signedArea(p)), 0);

describe('mark geometry (Ruby mark_rects)', () => {
  const { red, white, cut } = markRects(P);

  it('has the Ruby features', () => {
    // 3 big + 3 small + 2 plus arms + box + 21 x-vernier + 21 y-vernier bars
    expect(red).toHaveLength(3 + 3 + 2 + 1 + 42);
    // 3 big + 3 small + 4 plus caps + frame + 42 vernier bars
    expect(white).toHaveLength(3 + 3 + 4 + 1 + 42);
    expect(cut).toHaveLength(1);
  });

  it('brushes: 200 µm and 40 µm fingers whose two layers meet end to end', () => {
    const big = red.slice(0, 3);
    for (const [k, r] of big.entries()) {
      expect(r[3] - r[1]).toBe(200);
      expect(r[0]).toBe(0); // layer-1 finger starts where the layer-2 finger ends
      expect(white[k][2]).toBe(0);
      expect([white[k][1], white[k][3]]).toEqual([r[1], r[3]]);
    }
    const small = red.slice(3, 6);
    for (const r of small) expect(r[2] - r[0]).toBe(40);
  });

  it('verniers: 4 µm bars, 10.0 µm on layer 1 vs 10.5 µm on layer 2, only the middle pair aligned', () => {
    const xRed = red.filter((r) => r[1] === -150 && r[2] - r[0] === 4).map((r) => (r[0] + r[2]) / 2);
    const xWhite = white.filter((r) => r[3] === -150 && r[2] - r[0] === 4).map((r) => (r[0] + r[2]) / 2);
    expect(xRed).toHaveLength(21);
    expect(xWhite).toHaveLength(21);
    const aligned = xRed.filter((x, k) => Math.abs(x - xWhite[k]) < 1e-9);
    expect(aligned).toEqual([450]);
  });

  it('centres the window on the features as the Ruby script does', () => {
    expect(markMid(P)).toEqual([5, -250]);
  });
});

describe('mark placement', () => {
  it('4": reproduces the Ruby mark positions and keeps all 596 grids', () => {
    const w = waferLayout(defaultSpec(), profile);
    expect(w.sites).toHaveLength(596);
    expect(w.removedForMarks).toBe(0);
    const pos = Object.fromEntries(w.marks.map((m) => [m.site.name, m.origin.map((v) => Math.round(v))]));
    // Printed by the Ruby scripts ("right mark at (43925, 0) um" ...).
    expect(pos).toEqual({
      right: [43925, 0],
      left: [-43925, 0],
      'upper right': [32566, 32566],
      'upper left': [-32566, 32566],
      'lower left': [-32021, -32021],
      'lower right': [32021, -32021],
    });
    // Mirrored like the scripts, so the fine marks face the centre.
    expect(w.marks.map((m) => m.sx)).toEqual([1, -1, -1, 1, 1, -1]);
  });

  it.each([
    ['2in', 2],
    ['6in', 6],
  ] as const)('%s: %i windows inside the usable circle; grids touching them are removed', (size, n) => {
    const spec = defaultSpec();
    spec.wafer.size = size;
    const w = waferLayout(spec, profile);
    expect(w.marks).toHaveLength(n);
    expect(w.removedForMarks).toBeGreaterThan(0);
    for (const m of w.marks) {
      const [x1, y1, x2, y2] = m.window;
      for (const [x, y] of [[x1, y1], [x1, y2], [x2, y1], [x2, y2]]) expect(Math.hypot(x, y)).toBeLessThanOrEqual(w.usableRadius);
      for (const s of w.sites) {
        const dx = Math.max(x1 - s.x, 0, s.x - x2);
        const dy = Math.max(y1 - s.y, 0, s.y - y2);
        expect(Math.hypot(dx, dy)).toBeGreaterThanOrEqual(w.gridFootprintR + P.gridGap);
      }
    }
  });

  it('build places one ALIGN cell per window in the wafer', () => {
    const r = buildDesign(defaultSpec(), profile);
    const align = r.library.cells.filter((c) => c.name.startsWith(CELL.alignPrefix));
    expect(align).toHaveLength(6);
    const top = r.library.cells.find((c) => c.name === CELL.wafer)!;
    expect(top.refs.filter((x) => x.cell.startsWith(CELL.alignPrefix))).toHaveLength(6);
  });
});

describe('window shapes = window - keep-out - layer-2 features (sampled)', () => {
  const w = waferLayout(defaultSpec(), profile);
  const centres = w.sites.map((s) => [s.x, s.y] as const);
  // 4" left window: its corners are cut around neighbouring grids.
  const m = w.marks[1];
  const g = markGeometry(P, m, centres, w.gridFootprintR);
  const { red, white, cut } = markRects(P);
  const whites = placeRects(white, m.origin[0], m.origin[1], m.sx);
  const cuts = placeRects(cut, m.origin[0], m.origin[1], m.sx);
  const reds = placeRects(red, m.origin[0], m.origin[1], m.sx);
  const keep = centres
    .filter(([x, y]) => Math.hypot(x - (m.window[0] + m.window[2]) / 2, y - (m.window[1] + m.window[3]) / 2) < 6000)
    .map(([x, y]) => keepOutPolygon(x, y, w.gridFootprintR, P.gridGap));

  const expectedL2 = (x: number, y: number) =>
    inRect(m.window, x, y) &&
    !keep.some((k) => pointInPolygon(x, y, k)) &&
    !(whites.some((r) => inRect(r, x, y)) && !cuts.some((r) => inRect(r, x, y)));
  const ours = (polys: Pt[][], x: number, y: number) => polys.some((p) => pointInPolygon(x, y, p));

  it('really is cut around grids (this window touches a keep-out)', () => {
    const touched = keep.some((k) => k.some(([x, y]) => inRect(m.window, x, y)));
    expect(touched).toBe(true);
  });

  it('matches at sampled points, including inside the vernier and box-in-box', () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const [x1, y1, x2, y2] = m.window;
    const pts: Pt[] = [];
    for (let k = 0; k < 4000; k++) pts.push([x1 - 50 + rnd() * (x2 - x1 + 100), y1 - 50 + rnd() * (y2 - y1 + 100)]);
    // Dense samples on the fine marks.
    const [bx, by] = [m.origin[0] + m.sx * 450, m.origin[1] + 250];
    for (let k = 0; k < 1500; k++) pts.push([bx - 200 + rnd() * 400, by - 600 + rnd() * 1000]);
    for (const [x, y] of pts) {
      const near = [[0.01, 0], [-0.01, 0], [0, 0.01], [0, -0.01]].every(([dx, dy]) => expectedL2(x + dx, y + dy) === expectedL2(x, y));
      if (!near) continue;
      expect(ours(g.layer2, x, y), `layer 2 at (${x}, ${y})`).toBe(expectedL2(x, y));
      expect(ours(g.layer1, x, y)).toBe(reds.some((r) => inRect(r, x, y)));
    }
  }, 60_000);

  it('layer-2 pieces do not overlap (areas add up)', () => {
    const full = (m.window[2] - m.window[0]) * (m.window[3] - m.window[1]);
    expect(area(g.layer2)).toBeLessThan(full);
    // Pieces are disjoint: the sum of areas equals the area of their union,
    // estimated by sampling.
    let seed = 3;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    let hits = 0;
    let doubles = 0;
    for (let k = 0; k < 20000; k++) {
      const x = m.window[0] + rnd() * (m.window[2] - m.window[0]);
      const y = m.window[1] + rnd() * (m.window[3] - m.window[1]);
      const c = g.layer2.filter((p) => pointInPolygon(x, y, p)).length;
      if (c) hits++;
      if (c > 1) doubles++;
    }
    expect(doubles).toBe(0);
    expect(Math.abs(hits / 20000 - area(g.layer2) / full)).toBeLessThan(0.01);
  });
});

describe('decomposition helpers', () => {
  it('rectilinearDifference cuts holes out exactly', () => {
    const out = rectilinearDifference([[0, 0, 10, 10]], [[2, 2, 4, 4], [3, 3, 6, 5]]);
    const a = out.reduce((s, r) => s + (r[2] - r[0]) * (r[3] - r[1]), 0);
    expect(a).toBe(100 - (4 + 6 - 1));
  });

  it('rectMinusConvex removes a polygon inside, on an edge and across a corner', () => {
    const hex: Pt[] = [[5, 3], [7, 4], [7, 6], [5, 7], [3, 6], [3, 4]];
    const inside = rectMinusConvex([0, 0, 10, 10], [hex]);
    expect(area(inside)).toBeCloseTo(100 - Math.abs(signedArea(hex)), 9);
    const sq: Pt[] = [[8, 8], [12, 8], [12, 12], [8, 12]];
    expect(area(rectMinusConvex([0, 0, 10, 10], [sq]))).toBeCloseTo(96, 9);
    const tri: Pt[] = [[-2, 5], [5, -2], [-2, -2]];
    expect(area(rectMinusConvex([0, 0, 10, 10], [tri]))).toBeCloseTo(100 - 4.5, 9);
  });
});
