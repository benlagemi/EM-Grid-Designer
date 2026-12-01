import { describe, expect, it } from 'vitest';
import { defaultSpec, validateSpec } from './spec.ts';
import { waferLayout } from './wafer.ts';
import { buildDesign, CELL } from './build.ts';
import { countInstances } from './library.ts';
import type { ProcessProfile } from './profile.ts';
import profileJson from '../config/process-profile.json';

const profile = profileJson as ProcessProfile;

describe('wafer layout', () => {
  it.each(['2in', '4in', '6in'])('%s: every grid footprint lies inside the usable radius', (size) => {
    const spec = defaultSpec();
    spec.wafer.size = size;
    const w = waferLayout(spec, profile);
    expect(w.sites.length).toBeGreaterThan(0);
    for (const s of w.sites) expect(Math.hypot(s.x, s.y) + 1525).toBeLessThanOrEqual(w.usableRadius);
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
    s.grid.mesh = { type: 'square', pitch: 100, bar: 150 };
    s.wafer.pitch = 3000;
    s.wafer.size = '8in';
    const paths = validateSpec(s, profile).map((i) => i.path);
    expect(paths).toContain('grid.mesh.bar');
    expect(paths).toContain('wafer.pitch');
    expect(paths).toContain('wafer.size');
  });

  it('refuses to build an invalid spec', () => {
    const s = defaultSpec();
    s.grid.rimWidth = -1;
    expect(() => buildDesign(s, profile)).toThrow(/grid.rimWidth/);
  });
});
