import { describe, expect, it } from 'vitest';
import { buildDesign, CELL } from '../build.ts';
import { defaultSpec, validateSpec, type BarsMesh, type DesignSpec } from '../spec.ts';
import { flattenLayer } from '../library.ts';
import type { ProcessProfile } from '../profile.ts';
import profileJson from '../../config/process-profile.json';
import { circle, maxRadius, pointInPolygon } from './polygon.ts';
import { DISC_VERTICES } from './rim.ts';
import { barSlots } from './bars.ts';

const profile = profileJson as unknown as ProcessProfile;

function barSpec(bar: number, slot: number, mark = false): DesignSpec {
  const s = defaultSpec();
  s.designs[0].grid.mesh = { type: 'bars', bar, slot };
  s.institution = mark ? 'TECHNION' : '';
  return s;
}

describe.each([
  [50, 80],
  [20, 43],
  [100, 117],
])('parallel bars: bar %i µm, slot %i µm', (bar, slot) => {
  const s = barSpec(bar, slot);
  const r = buildDesign(s, profile, { gridOnly: true });
  const meshR = r.grid.meshR;
  const polys = flattenLayer(r.library, CELL.grid, 'mesh');
  const disc = circle(0, 0, s.designs[0].grid.diameter / 2, DISC_VERTICES);
  const slots = r.grid.windowPolys;
  const expected = (x: number, y: number) => pointInPolygon(x, y, disc) && !slots.some((w) => pointInPolygon(x, y, w));
  const ours = (x: number, y: number) => polys.some((p) => pointInPolygon(x, y, p));

  it('is valid for the process profile', () => {
    expect(validateSpec(s, profile)).toEqual([]);
  });

  it('keeps only slots that lie fully inside the mesh radius and are at least as long as wide', () => {
    expect(slots.length).toBeGreaterThan(5);
    for (const w of slots) {
      expect(maxRadius(w)).toBeLessThanOrEqual(meshR + 1e-9);
      const h = w[2][1] - w[0][1];
      expect(h).toBeGreaterThanOrEqual(slot);
      expect(w[1][0] - w[0][0]).toBeCloseTo(slot, 9);
    }
    // One slot centred on the grid, slots one pitch apart.
    const xs = slots.map((w) => (w[0][0] + w[1][0]) / 2).sort((a, b) => a - b);
    expect(xs).toContain(0);
    for (let k = 1; k < xs.length; k++) expect(xs[k] - xs[k - 1]).toBeCloseTo(bar + slot, 9);
    expect(slots.length).toBe(barSlots({ type: 'bars', bar, slot } as BarsMesh, meshR).length);
  });

  it('draws nothing outside the gold disc', () => {
    for (const p of polys) expect(maxRadius(p)).toBeLessThanOrEqual(s.designs[0].grid.diameter / 2 + 1e-9);
  });

  it('covers the same area as "disc minus slots" (sampled)', () => {
    let seed = 99;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const R = s.designs[0].grid.diameter / 2 + 20;
    let compared = 0;
    for (let k = 0; k < 6000; k++) {
      const x = (rnd() * 2 - 1) * R;
      const y = (rnd() * 2 - 1) * R;
      const e = expected(x, y);
      const clear = [[0.02, 0], [-0.02, 0], [0, 0.02], [0, -0.02]].every(([dx, dy]) => expected(x + dx, y + dy) === e);
      if (!clear) continue;
      compared++;
      expect(ours(x, y), `(${x}, ${y})`).toBe(e);
    }
    expect(compared).toBeGreaterThan(5900);
  });

  it('reports the open area of the slots', () => {
    const area = slots.reduce((a, w) => a + slot * (w[2][1] - w[0][1]), 0);
    expect(r.stats.openAreaFractionInsideRim).toBeCloseTo(area / (Math.PI * meshR * meshR), 12);
    expect(r.stats.windowsPerGrid).toBe(slots.length);
  });
});

describe('parallel bars: validation', () => {
  it('limits the slot width to the catalog range', () => {
    expect(validateSpec(barSpec(50, 30), profile).map((i) => i.path)).toContain('designs.0.grid.mesh.slot');
    expect(validateSpec(barSpec(50, 210), profile).map((i) => i.path)).toContain('designs.0.grid.mesh.slot');
  });

  it('cuts the institution name out of the rim at the top', () => {
    const r = buildDesign(barSpec(50, 80, true), profile, { gridOnly: true });
    expect(r.grid.rimText.length).toBeGreaterThan(10);
    const polys = flattenLayer(r.library, CELL.grid, 'mesh');
    // the first stroke of the T is not gold
    const st = r.grid.rimText[0];
    const cx = st.reduce((a, q) => a + q[0], 0) / st.length;
    const cy = st.reduce((a, q) => a + q[1], 0) / st.length;
    expect(cy).toBeGreaterThan(r.grid.meshR);
    expect(polys.some((p) => pointInPolygon(cx, cy, p))).toBe(false);
  });
});
