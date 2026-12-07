import { describe, expect, it } from 'vitest';
import { defaultSpec, validateSpec } from './spec.ts';
import { waferLayout } from './wafer.ts';
import { buildDesign, CELL } from './build.ts';
import { countInstances } from './library.ts';
import type { ProcessProfile } from './profile.ts';
import profileJson from '../config/process-profile.json';

const profile = profileJson as unknown as ProcessProfile;

describe('wafer layout', () => {
  it.each(['2in', '6in'])('%s (no outline): every grid footprint lies inside the usable radius', (size) => {
    const spec = defaultSpec();
    spec.wafer.size = size;
    const w = waferLayout(spec, profile);
    expect(w.placementRule).toBe('footprint-in-radius');
    expect(w.sites.length).toBeGreaterThan(0);
    for (const s of w.sites) expect(Math.hypot(s.x, s.y) + 1525).toBeLessThanOrEqual(w.usableRadius);
  });

  it('4": uses the Ruby outline and gives the real mask\'s 596 grids', () => {
    const w = waferLayout(defaultSpec(), profile);
    expect(w.placementRule).toBe('centre-in-outline');
    expect(w.sites).toHaveLength(596);
    // Spot checks against the Ruby script's grid CSV (EM_Grid_Wafer_Mask2_grids.csv).
    const byId = new Map(w.sites.map((s) => [s.id, s]));
    for (const [id, x, y, i, j] of [
      ['G001', -5160, 44686.89, -2, 15],
      ['G002', -1720, 44686.89, -1, 15],
      ['G299', -27520, 0, -8, 0],
      ['G596', 10320, -41707.764, 3, -14],
    ] as const) {
      const s = byId.get(id)!;
      expect([s.i, s.j]).toEqual([i, j]);
      expect(s.x).toBeCloseTo(x, 3);
      expect(s.y).toBeCloseTo(y, 3);
    }
  });

  it('uses the Ruby hexagonal lattice (3440 µm, rows 3·RC_HALF apart, odd rows shifted)', () => {
    const w = waferLayout(defaultSpec(), profile);
    expect(w.rowPitch).toBeCloseTo(2979.126, 6);
    const odd = w.sites.find((s) => s.j === 1 && s.i === 0)!;
    expect(odd.x).toBe(1720);
    expect(odd.y).toBeCloseTo(2979.126, 6);
  });

  it('gives unique, ordered ids (top row first, left to right)', () => {
    const w = waferLayout(defaultSpec(), profile);
    expect(new Set(w.sites.map((s) => s.id)).size).toBe(w.sites.length);
    expect(w.sites[0].id).toBe('G001');
    for (let k = 1; k < w.sites.length; k++) {
      const a = w.sites[k - 1];
      const b = w.sites[k];
      expect(a.y > b.y || (a.y === b.y && a.x < b.x)).toBe(true);
    }
  });

  it('counts grids by placed instances, not by polygons', () => {
    const r = buildDesign(defaultSpec(), profile);
    expect(countInstances(r.library, CELL.wafer, CELL.grid)).toBe(r.wafer.sites.length);
    expect(r.stats.gridCount).toBe(r.wafer.sites.length);
  });
});

describe('spec validation', () => {
  it('accepts the default spec', () => {
    expect(validateSpec(defaultSpec(), profile)).toEqual([]);
  });

  it('rejects out-of-range and inconsistent values', () => {
    const s = defaultSpec();
    s.designs[0].grid.mesh = { type: 'square', pitch: 100, bar: 150 };
    s.wafer.pitch = 3000;
    s.wafer.size = '8in';
    const paths = validateSpec(s, profile).map((i) => i.path);
    expect(paths).toContain('designs.0.grid.mesh.bar');
    expect(paths).toContain('wafer.pitch');
    expect(paths).toContain('wafer.size');
  });

  it('refuses to build an invalid spec', () => {
    const s = defaultSpec();
    s.designs[0].grid.rimWidth = -1;
    expect(() => buildDesign(s, profile)).toThrow(/grid.rimWidth/);
  });
});
