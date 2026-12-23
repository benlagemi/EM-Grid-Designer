import { describe, expect, it } from 'vitest';
import { defaultSpec, validateSpec } from '../spec.ts';
import { buildDesign } from '../build.ts';
import type { ProcessProfile } from '../profile.ts';
import profileJson from '../../config/process-profile.json';
import { strut } from './struts.ts';

const profile = profileJson as unknown as ProcessProfile;

function build(pitch: number, diameter = 3009) {
  const spec = defaultSpec();
  spec.wafer.pitch = pitch;
  spec.designs[0].grid.diameter = diameter;
  return buildDesign(spec, profile);
}

/** Distance of the two corners of a strut's end k (0: start, 1: end) from a point. */
function endCornerDist(pts: readonly (readonly [number, number])[], end: 0 | 1, x: number, y: number): number {
  const [a, b] = end === 0 ? [pts[0], pts[3]] : [pts[1], pts[2]];
  return Math.max(Math.hypot(a[0] - x, a[1] - y), Math.hypot(b[0] - x, b[1] - y));
}

describe('bridges and spokes follow the grid spacing', () => {
  for (const [pitch, diameter] of [[3100, 3009], [3440, 3009], [4500, 3009], [6000, 3009], [6000, 2000]] as const) {
    it(`every bridge reaches into both gold discs (spacing ${pitch} µm, grid ${diameter} µm)`, () => {
      const r = build(pitch, diameter);
      const s = r.struts!;
      const R = diameter / 2;
      expect(s.bridges).toBeGreaterThan(0);
      expect(s.skipped).toBe(0);
      for (const b of s.struts) {
        const [p, q] = b.sites.map((k) => r.wafer.sites[k]);
        expect(endCornerDist(b.pts, 0, p.x, p.y)).toBeLessThan(R);
        if (b.kind === 'bridge') expect(endCornerDist(b.pts, 1, q.x, q.y)).toBeLessThan(R);
      }
    });
  }

  it('matches the Ruby bridges at the default 3440 µm: midpoint ± 365 µm', () => {
    const r = build(3440);
    const b = r.struts!.struts.find((x) => x.kind === 'bridge')!;
    const [p, q] = b.sites.map((k) => r.wafer.sites[k]);
    const P = r.wafer.pitch;
    const ux = (q.x - p.x) / P;
    const uy = (q.y - p.y) / P;
    const ruby = strut((p.x + q.x) / 2, (p.y + q.y) / 2, ux, uy, -365, 365, profile.waferField.bridgeWidth / 2);
    b.pts.forEach((c, k) => {
      expect(c[0]).toBeCloseTo(ruby[k][0], 6);
      expect(c[1]).toBeCloseTo(ruby[k][1], 6);
    });
    expect(r.struts!.bridges).toBe(1129);
    expect(r.struts!.spokes).toBe(186);
  });

  it('limits the spacing to 3100-6000 µm and keeps hole fields apart', () => {
    expect(profile.limits.waferPitch).toEqual({ min: 3100, max: 6000 });
    const spec = defaultSpec();
    // 3100 µm with the standard grid: 3100 - 3050 = 50 µm between hole fields.
    spec.wafer.pitch = 3100;
    expect(validateSpec(spec, profile).filter((i) => i.path === 'wafer.pitch')).toEqual([]);
    // The largest grid (3100 µm, hole field 3141 µm) needs more than the minimum spacing.
    spec.designs[0].grid.diameter = 3100;
    expect(validateSpec(spec, profile).find((i) => i.path === 'wafer.pitch')?.message).toMatch(/at least 3142 µm/);
    spec.wafer.pitch = 6001;
    expect(validateSpec(spec, profile).some((i) => i.path === 'wafer.pitch')).toBe(true);
  });
});
