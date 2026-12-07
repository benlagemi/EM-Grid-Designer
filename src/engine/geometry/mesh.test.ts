import { describe, expect, it } from 'vitest';
import { buildDesign, CELL } from '../build.ts';
import { defaultSpec, type DesignSpec, type Mesh } from '../spec.ts';
import { flattenLayer, countInstances } from '../library.ts';
import type { ProcessProfile } from '../profile.ts';
import type { Pt } from '../types.ts';
import profileJson from '../../config/process-profile.json';
import { circle, maxRadius, pointInPolygon, translate } from './polygon.ts';
import { DISC_VERTICES, ORIENTATION_MARK } from './rim.ts';

const profile = profileJson as unknown as ProcessProfile;

function spec(mesh: Mesh, rimWidth: number, mark = false): DesignSpec {
  const s = defaultSpec();
  s.designs[0].grid.mesh = mesh;
  s.designs[0].grid.rimWidth = rimWidth;
  s.designs[0].grid.orientationMark.enabled = mark;
  return s;
}

// Ruby reference designs: mask 1 "D3" (200 mesh) and mask 2 "X2" (2 x area hexagon).
const D3 = spec({ type: 'square', pitch: 125, bar: 35 }, 260);
const X2 = spec({ type: 'hex', pitch: 50 * Math.SQRT2 + 9, bar: 9 }, 215);

/** Material polygons of one grid with a bounding-box index for point queries. */
function materialOf(s: DesignSpec) {
  const r = buildDesign(s, profile, { gridOnly: true });
  const polys = flattenLayer(r.library, CELL.grid, 'mesh').map((pts) => {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return { pts, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  });
  const isMaterial = (x: number, y: number) =>
    polys.some((p) => x >= p.x0 && x <= p.x1 && y >= p.y0 && y <= p.y1 && pointInPolygon(x, y, p.pts));
  return { r, polys, isMaterial };
}

/** What the Ruby script draws: disc (256-gon) minus the windows fully inside the mesh radius. */
function rubyMaterial(s: DesignSpec, windows: Pt[][]) {
  const disc = circle(0, 0, s.designs[0].grid.diameter / 2, DISC_VERTICES);
  const boxed = windows.map((pts) => {
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    return { pts, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
  });
  return (x: number, y: number) =>
    pointInPolygon(x, y, disc) &&
    !boxed.some((w) => x >= w.x0 && x <= w.x1 && y >= w.y0 && y <= w.y1 && pointInPolygon(x, y, w.pts));
}

// Deterministic pseudo-random points.
function* samples(n: number, radius: number) {
  let seed = 12345;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (let k = 0; k < n; k++) yield [(rnd() * 2 - 1) * radius, (rnd() * 2 - 1) * radius] as const;
}

describe.each([
  ['square 200 mesh (Ruby D3)', D3],
  ['hex x2 (Ruby X2)', X2],
])('mesh: %s', (_name, s) => {
  const { r, polys, isMaterial } = materialOf(s);
  const windows = r.grid.windowCenters.map(([x, y]) => translate(r.grid.windowPoly, x, y));
  const expected = rubyMaterial(s, windows);

  it('keeps exactly the windows that lie fully inside the mesh radius', () => {
    for (const w of windows) expect(maxRadius(w)).toBeLessThanOrEqual(r.grid.meshR + 0.01);
    expect(windows.length).toBe(r.stats.windowsPerGrid);
    expect(windows.length).toBeGreaterThan(100);
  });

  it('never draws material outside the gold disc', () => {
    for (const p of polys) expect(maxRadius(p.pts)).toBeLessThanOrEqual(s.designs[0].grid.diameter / 2 + 1e-9);
  });

  it('covers the same area as "disc minus windows" (sampled)', () => {
    const tol = 0.02; // µm; skip points this close to an edge
    let compared = 0;
    for (const [x, y] of samples(6000, s.designs[0].grid.diameter / 2 + 20)) {
      const e = expected(x, y);
      const unambiguous = [[tol, 0], [-tol, 0], [0, tol], [0, -tol]].every(([dx, dy]) => expected(x + dx, y + dy) === e);
      if (!unambiguous) continue;
      compared++;
      expect(isMaterial(x, y), `point (${x}, ${y})`).toBe(e);
    }
    expect(compared).toBeGreaterThan(5900);
  });

  it('has no gap at bar junctions (points right at the cell corners)', () => {
    // Every cell corner between kept windows must be material.
    for (const [cx, cy] of r.grid.windowCenters.slice(0, 50)) {
      for (const [vx, vy] of r.grid.windowPoly) {
        // Point just outside the window corner, towards the junction.
        const k = 1 + 0.5 / Math.hypot(vx, vy);
        expect(isMaterial(cx + vx * k, cy + vy * k)).toBe(true);
      }
    }
  });

  it('places bars as arrays (hierarchy, not flat polygons)', () => {
    const grid = r.library.cells.find((c) => c.name === CELL.grid)!;
    const arrayed = grid.arrays.reduce((n, a) => n + a.cols * a.rows, 0);
    expect(arrayed).toBeGreaterThan(grid.boundaries.length);
    expect(countInstances(r.library, CELL.grid, `${CELL.meshPrefix}BAR0`)).toBeGreaterThan(100);
  });
});

describe('orientation mark', () => {
  it('cuts two notches of different width into the outer rim edge only', () => {
    const s = spec({ type: 'square', pitch: 125, bar: 35 }, 215, true);
    const { isMaterial } = materialOf(s);
    const R = s.designs[0].grid.diameter / 2;
    const depth = ORIENTATION_MARK.depthFraction * s.designs[0].grid.rimWidth;
    const at = (deg: number, r: number) => isMaterial(r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180));
    for (const n of ORIENTATION_MARK.notches) {
      expect(at(n.angleDeg, R - depth / 2)).toBe(false); // inside the notch
      expect(at(n.angleDeg, R - depth - 5)).toBe(true); // rim kept below it
      const halfDeg = ((n.width / 2 + 10) / R) * (180 / Math.PI);
      expect(at(n.angleDeg + halfDeg, R - 5)).toBe(true); // just beside the notch
    }
    expect(at(0, R - 5)).toBe(true);
    const [a, b] = ORIENTATION_MARK.notches;
    expect(a.width).not.toBe(b.width);
  });
});
