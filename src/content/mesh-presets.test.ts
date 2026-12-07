import { describe, expect, it } from 'vitest';
import { SQUARE_MESH_PRESETS } from './mesh-presets.ts';
import { MESH_CONVENTION_UM, latticeOpenFraction, meshWindow, validateSpec, defaultSpec } from '../engine/index.ts';
import { PROFILE } from '../config/profile.ts';

describe('catalog mesh presets', () => {
  it('use the catalog convention pitch = 25000 / mesh, rounded to whole µm', () => {
    expect(SQUARE_MESH_PRESETS.map((p) => [p.mesh, p.pitch])).toEqual([
      [75, 333],
      [100, 250],
      [150, 167],
      [200, 125],
      [400, 63],
    ]);
    for (const p of SQUARE_MESH_PRESETS) expect(p.pitch).toBe(Math.round(MESH_CONVENTION_UM / p.mesh));
  });

  it('give valid square-mesh specs with the catalog bar widths', () => {
    for (const p of SQUARE_MESH_PRESETS) {
      const s = defaultSpec();
      s.designs[0].grid.mesh = { type: 'square', pitch: p.pitch, bar: p.bar };
      expect(validateSpec(s, PROFILE)).toEqual([]);
    }
  });

  it('200 mesh with a 40 µm bar: window 85 µm, open area 46 %', () => {
    const m = { type: 'square' as const, pitch: 125, bar: 40 };
    expect(meshWindow(m)).toBe(85);
    expect(Math.round(100 * latticeOpenFraction(m))).toBe(46);
  });
});
