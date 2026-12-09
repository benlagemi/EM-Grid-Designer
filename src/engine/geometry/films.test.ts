import { describe, expect, it } from 'vitest';
import { buildDesign, CELL } from '../build.ts';
import { defaultSpec, loadSpec, validateSpec, type DesignSpec, type Mesh } from '../spec.ts';
import { flattenLayer } from '../library.ts';
import type { ProcessProfile } from '../profile.ts';
import type { Pt } from '../types.ts';
import profileJson from '../../config/process-profile.json';
import { pointInPolygon, scale, translate } from './polygon.ts';

const profile = profileJson as unknown as ProcessProfile;

function spec(mesh: Mesh, film: DesignSpec['designs'][0]['film']): DesignSpec {
  const s = defaultSpec();
  s.designs[0].grid.mesh = mesh;
  s.designs[0].film = film;
  s.institution = ''; // only the film on layer 1 here (rim text tested elsewhere)
  return s;
}

/** Window (or slot) grown by d, as the expected opening (before clipping at the mesh radius). */
function grown(poly: Pt[], d: number, mesh: Mesh): Pt[] {
  if (mesh.type === 'bars') {
    const xs = poly.map((p) => p[0]);
    const ys = poly.map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs) - d, Math.max(...xs) + d, Math.min(...ys) - d, Math.max(...ys) + d];
    return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  }
  const cx = poly.reduce((a, p) => a + p[0], 0) / poly.length;
  if (mesh.type === 'radial') throw new Error('radial openings are tested separately');
  const cy = poly.reduce((a, p) => a + p[1], 0) / poly.length;
  const inr = (mesh.pitch - mesh.bar) / 2;
  return translate(scale(translate(poly, -cx, -cy), (inr + d) / inr), cx, cy);
}

describe.each([
  ['square 200 mesh', { type: 'square', pitch: 125, bar: 40 } as Mesh],
  ['hex', { type: 'hex', pitch: 59, bar: 9 } as Mesh],
  ['parallel bars', { type: 'bars', bar: 50, slot: 80 } as Mesh],
])('bare mesh (%s)', (_n, mesh) => {
  it.each([0, 3, -4])('layer 1 = windows grown by %i µm, clipped at the mesh radius; nothing under bars or rim', (d) => {
    const s = spec(mesh, { type: 'bare', openingOffset: d });
    expect(validateSpec(s, profile)).toEqual([]);
    const r = buildDesign(s, profile, { gridOnly: true });
    const open = flattenLayer(r.library, CELL.grid, 'holes');
    const gold = flattenLayer(r.library, CELL.grid, 'mesh');
    const meshR = r.grid.meshR;
    const expected = r.grid.windowPolys.map((w) => grown(w, d, mesh));
    const exp = (x: number, y: number) => Math.hypot(x, y) < meshR && expected.some((p) => pointInPolygon(x, y, p));
    let seed = 31;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    let compared = 0;
    for (let k = 0; k < 4000; k++) {
      const x = (rnd() * 2 - 1) * 1520;
      const y = (rnd() * 2 - 1) * 1520;
      const e = exp(x, y);
      if ([[0.02, 0], [-0.02, 0], [0, 0.02], [0, -0.02]].some(([dx, dy]) => exp(x + dx, y + dy) !== e)) continue;
      compared++;
      expect(open.filter((p) => pointInPolygon(x, y, p)).length, `(${x}, ${y})`).toBe(e ? 1 : 0);
      // with offset <= 0 an opening never overlaps gold
      if (d <= 0 && e) expect(gold.some((p) => pointInPolygon(x, y, p))).toBe(false);
    }
    expect(compared).toBeGreaterThan(3500);
    // never under the rim
    for (const p of open) for (const [x, y] of p) expect(Math.hypot(x, y)).toBeLessThanOrEqual(meshR + 1e-9);
  }, 60_000);
});

describe('continuous foil', () => {
  it('leaves layer 1 empty inside the grid', () => {
    const r = buildDesign(spec({ type: 'square', pitch: 125, bar: 40 }, { type: 'continuous' }), profile, { gridOnly: true });
    expect(flattenLayer(r.library, CELL.grid, 'holes')).toHaveLength(0);
    expect(r.stats.holesPerGrid).toBe(0);
  });

  it('keeps the same wafer layout as a round-hole film (hole-field footprint)', () => {
    const a = buildDesign(defaultSpec(), profile);
    const b = buildDesign(spec({ type: 'square', pitch: 125, bar: 40 }, { type: 'continuous' }), profile);
    expect(b.wafer.gridFootprintR).toBe(a.wafer.gridFootprintR);
    expect(b.wafer.sites.length).toBe(a.wafer.sites.length);
    expect(b.struts!.spokes).toBe(a.struts!.spokes);
  });

  it('old "none" films load as continuous foil', () => {
    const s = defaultSpec();
    const json = JSON.parse(JSON.stringify(s));
    json.designs[0].film = { type: 'none' };
    expect(loadSpec(json).designs[0].film).toEqual({ type: 'continuous' });
  });
});

describe('opening offset limits', () => {
  it('rejects offsets that would make openings vanish or merge', () => {
    const m: Mesh = { type: 'square', pitch: 125, bar: 40 };
    expect(validateSpec(spec(m, { type: 'bare', openingOffset: -45 }), profile).map((i) => i.path)).toContain('designs.0.film.openingOffset');
    expect(validateSpec(spec(m, { type: 'bare', openingOffset: 20 }), profile).map((i) => i.path)).toContain('designs.0.film.openingOffset');
  });
});

describe('square holes in the build', () => {
  it('one square hole cell, placed by row arrays inside the film cell; checks test the real gap', async () => {
    const { runChecks } = await import('../checks/checks.ts');
    const s = spec({ type: 'square', pitch: 125, bar: 40 }, { type: 'square', side: 2, spacing: 2, lattice: 'square' });
    expect(validateSpec(s, profile)).toEqual([]);
    const r = buildDesign(s, profile, { gridOnly: true });
    const hole = r.library.cells.find((c) => c.name === CELL.hole)!;
    expect(hole.boundaries).toHaveLength(1);
    expect(hole.boundaries[0].layer).toBe('holes');
    expect(hole.boundaries[0].pts).toHaveLength(4);
    const film = r.library.cells.find((c) => c.name === CELL.film)!;
    expect(film.arrays.length).toBeGreaterThan(700);
    expect(film.arrays.every((a) => a.cell === CELL.hole && a.rows === 1)).toBe(true);
    // 4 µm square lattice over the 3050 µm field: about pi * 1523.6^2 / 16 holes
    expect(r.designs[0].stats.holesPerGrid / ((Math.PI * (1525 - Math.SQRT2) ** 2) / 16)).toBeCloseTo(1, 2);

    const t = structuredClone(s);
    t.designs[0].film = { type: 'square', side: 2, spacing: 2, lattice: 'triangular' };
    const gap = runChecks(t, profile, buildDesign(t, profile, { gridOnly: true })).find((c) => c.id === 'd0.holegap')!;
    expect(gap.detail).toContain('1.46');

    // 10 µm squares, 11 µm pitch: rows 9.53 µm apart, so neighbouring rows overlap
    t.designs[0].film = { type: 'square', side: 10, spacing: 1, lattice: 'triangular' };
    expect(validateSpec(t, profile).map((i) => i.path)).toContain('designs.0.film.spacing');
  }, 60_000);
});
