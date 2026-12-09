import { describe, expect, it } from 'vitest';
import { buildDesign, CELL } from '../build.ts';
import { defaultSpec, validateSpec, type RadialMesh } from '../spec.ts';
import { flattenLayer } from '../library.ts';
import type { ProcessProfile } from '../profile.ts';
import profileJson from '../../config/process-profile.json';
import { runChecks } from '../checks/checks.ts';
import { pointInPolygon } from './polygon.ts';
import { INITIAL_SPOKES, radialLayout, windowArc } from './radial.ts';

const profile = profileJson as unknown as ProcessProfile;
const DEFAULT: RadialMesh = { type: 'radial', bar: 40, ringSpacing: 150, hubRadius: 100 };
/** Mesh radius of the standard grid: 3009 / 2 - 215. */
const MESH_R = 1289.5;

function spec(mesh: RadialMesh) {
  const s = defaultSpec();
  s.designs[0].grid.mesh = mesh;
  s.designs[0].film = { type: 'continuous' };
  s.institution = '';
  return s;
}

describe('radial layout (definition)', () => {
  const lay = radialLayout(DEFAULT, MESH_R);

  it('(a) ring centres at hub + k * spacing; (c) none closer than spacing/2 to the mesh radius', () => {
    expect(lay.rings).toEqual([250, 400, 550, 700, 850, 1000, 1150]);
    const last = lay.rings[lay.rings.length - 1];
    expect(last).toBeLessThanOrEqual(MESH_R - 75);
    expect(last + 150).toBeGreaterThan(MESH_R - 75);
    // the last band of windows reaches the mesh radius
    expect(lay.bands[lay.bands.length - 1]).toMatchObject({ rIn: 1170, rOut: MESH_R });
  });

  it('(b) 8 spokes from the hub, doubled where the next band would be wider than 2 x spacing', () => {
    expect(lay.bands[0].spokes).toBe(INITIAL_SPOKES);
    expect(lay.doublings).toEqual([
      { spokes: 16, startR: 400 },
      { spokes: 32, startR: 850 },
    ]);
    lay.bands.forEach((b, k) => {
      expect(windowArc(b.rOut, b.spokes, 40), `band ${k}`).toBeLessThanOrEqual(300);
      if (k > 0 && b.spokes > lay.bands[k - 1].spokes) expect(windowArc(b.rOut, lay.bands[k - 1].spokes, 40)).toBeGreaterThan(300);
    });
  });

  it('smallest window is the hub band width between spokes at the hub edge', () => {
    // 100 µm * (2π/8 - 2 asin(20/100))
    expect(lay.minWindow).toBeCloseTo(100 * (Math.PI / 4 - 2 * Math.asin(0.2)), 9);
    expect(lay.issue).toBeUndefined();
  });

  it('reports definitions that cannot be built', () => {
    expect(radialLayout({ ...DEFAULT, hubRadius: 50 }, MESH_R).issue).toMatch(/hub/);
    expect(radialLayout({ ...DEFAULT, ringSpacing: 40 }, MESH_R).issue).toMatch(/ring spacing/);
    const s = spec({ ...DEFAULT, hubRadius: 50 });
    expect(validateSpec(s, profile).map((i) => i.path)).toContain('designs.0.grid.mesh.hubRadius');
    expect(validateSpec(spec(DEFAULT), profile)).toEqual([]);
  });
});

/**
 * Independent point model of the definition: gold inside the mesh radius is
 * the hub, the ring bands and the spoke strips (each from its start radius).
 * Returns null within `eps` of an edge.
 */
function goldModel(mesh: RadialMesh, meshR: number, x: number, y: number, eps: number): boolean | null {
  const lay = radialLayout(mesh, meshR);
  const r = Math.hypot(x, y);
  const w = mesh.bar / 2;
  const edges: number[] = [r - mesh.hubRadius, meshR - r];
  let gold = r <= mesh.hubRadius || r >= meshR;
  for (const c of lay.rings) {
    edges.push(Math.abs(r - c) - w);
    if (Math.abs(r - c) <= w) gold = true;
  }
  const spokes: { phi: number; start: number }[] = [];
  for (let i = 0; i < INITIAL_SPOKES; i++) spokes.push({ phi: (2 * Math.PI * i) / INITIAL_SPOKES, start: 0 });
  let n = INITIAL_SPOKES;
  for (const d of lay.doublings) {
    for (let i = 0; i < d.spokes; i++) {
      const phi = (2 * Math.PI * i) / d.spokes;
      if (!spokes.some((s) => Math.abs(Math.cos(s.phi - phi) - 1) < 1e-12)) spokes.push({ phi, start: d.startR });
    }
    n = d.spokes;
  }
  expect(spokes).toHaveLength(n);
  for (const s of spokes) {
    const t = x * Math.cos(s.phi) + y * Math.sin(s.phi);
    const p = Math.abs(-x * Math.sin(s.phi) + y * Math.cos(s.phi));
    if (t < s.start - w) continue; // well before the spoke's start (inside its ring)
    edges.push(p - w);
    if (p <= w && t >= s.start) gold = true;
  }
  return edges.some((e) => Math.abs(e) < eps) ? null : gold;
}

describe('radial grid geometry', () => {
  it.each([
    ['default (40 / 150 / 100)', DEFAULT],
    ['narrow rings (20 / 90 / 60)', { type: 'radial', bar: 20, ringSpacing: 90, hubRadius: 60 } as RadialMesh],
    ['wide (60 / 300 / 200)', { type: 'radial', bar: 60, ringSpacing: 300, hubRadius: 200 } as RadialMesh],
  ])('%s: layer 2 matches the definition at random points; windows are open', (_n, mesh) => {
    const s = spec(mesh);
    expect(validateSpec(s, profile)).toEqual([]);
    const r = buildDesign(s, profile, { gridOnly: true });
    const gold = flattenLayer(r.library, CELL.grid, 'mesh');
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    let compared = 0;
    let open = 0;
    for (let k = 0; k < 6000; k++) {
      const x = (rnd() * 2 - 1) * 1300;
      const y = (rnd() * 2 - 1) * 1300;
      if (Math.hypot(x, y) > MESH_R + 5) continue;
      const e = goldModel(mesh, MESH_R, x, y, 0.05);
      if (e === null) continue;
      compared++;
      if (!e) open++;
      expect(gold.some((p) => pointInPolygon(x, y, p)), `(${x.toFixed(3)}, ${y.toFixed(3)})`).toBe(e);
      // window polygons agree with the model
      expect(r.grid.windowPolys.some((p) => pointInPolygon(x, y, p))).toBe(!e);
    }
    expect(compared).toBeGreaterThan(4000);
    expect(open).toBeGreaterThan(1000);
  }, 60_000);

  it('default grid: counts, open area, connected mesh, checks pass', () => {
    const s = spec(DEFAULT);
    const r = buildDesign(s, profile, { gridOnly: true });
    // windows: hub band 8, then 8, 16 x 3, 32 x 3 (bands 1..7)
    expect(r.designs[0].stats.windowsPerGrid).toBe(8 + 8 + 16 * 3 + 32 * 3);
    // open area from the polygons vs. a polar estimate of the definition
    const lay = radialLayout(DEFAULT, MESH_R);
    let est = 0;
    for (const b of lay.bands) {
      const steps = 400;
      for (let i = 0; i < steps; i++) {
        const rr = b.rIn + ((i + 0.5) * (b.rOut - b.rIn)) / steps;
        est += windowArc(rr, b.spokes, 40) * b.spokes * ((b.rOut - b.rIn) / steps);
      }
    }
    expect(r.designs[0].stats.openAreaFractionInsideRim * Math.PI * MESH_R ** 2).toBeCloseTo(est, -2);
    const checks = runChecks(s, profile, r);
    const byId = new Map(checks.map((c) => [c.id, c]));
    expect(byId.get('d0.islands')!.status).toBe('pass');
    expect(byId.get('d0.window')!.label).toMatch(/Smallest window/);
    expect(checks.filter((c) => c.status === 'fail')).toEqual([]);
  }, 60_000);

  it('builds on a full wafer', () => {
    const s = spec(DEFAULT);
    const r = buildDesign(s, profile);
    expect(r.wafer.sites).toHaveLength(596);
  }, 60_000);
});
