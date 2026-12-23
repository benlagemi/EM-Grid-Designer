import { describe, expect, it } from 'vitest';
import { defaultSpec, validateSpec } from '../spec.ts';
import { buildDesign } from '../build.ts';
import type { ProcessProfile } from '../profile.ts';
import profileJson from '../../config/process-profile.json';
import { strut, strutConnectivity } from './struts.ts';
import { runChecks } from '../checks/checks.ts';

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

describe('connectivity check (real contact, not counts)', () => {
  const held = (r: ReturnType<typeof build>, spec = defaultSpec()) => runChecks(spec, profile, r).find((c) => c.id === 'wafer.held')!;
  const specAt = (pitch: number) => {
    const s = defaultSpec();
    s.wafer.pitch = pitch;
    return s;
  };

  for (const pitch of [3100, 3440, 6000]) {
    it(`passes at ${pitch} µm: every grid reaches the frame`, () => {
      const r = build(pitch);
      const c = strutConnectivity(r.wafer, r.struts!.struts, profile, [3009 / 2]);
      expect(c.floating).toBe(0);
      expect(c.disconnected).toEqual([]);
      expect(held(r, specAt(pitch)).status).toBe('pass');
    });
  }

  it('fails with floating bridges (the old fixed midpoint ± 365 µm at 6000 µm)', () => {
    const r = build(6000);
    const hw = profile.waferField.bridgeWidth / 2;
    const P = r.wafer.pitch;
    r.struts = { ...r.struts!, struts: r.struts!.struts.map((b) => {
      if (b.kind !== 'bridge') return b;
      const [p, q] = b.sites.map((k) => r.wafer.sites[k]);
      return { ...b, pts: strut((p.x + q.x) / 2, (p.y + q.y) / 2, (q.x - p.x) / P, (q.y - p.y) / P, -365, 365, hw) };
    }) }; // a copy: the field (with its struts) is cached across builds
    const c = strutConnectivity(r.wafer, r.struts!.struts, profile, [3009 / 2]);
    expect(c.floating).toBe(r.struts!.bridges);
    expect(c.disconnected.length).toBeGreaterThan(0);
    const check = held(r, specAt(6000));
    expect(check.status).toBe('fail');
    expect(check.detail).toMatch(/not connected to the frame/);
    expect(check.detail).toMatch(/do not touch the rim or the frame/);
  });

  it('fails when bridged grids have no spoke to the frame', () => {
    const r = build(4500);
    r.struts = { ...r.struts!, struts: r.struts!.struts.filter((s) => s.kind === 'bridge') };
    const c = strutConnectivity(r.wafer, r.struts!.struts, profile, [3009 / 2]);
    expect(c.floating).toBe(0); // the bridges themselves are fine ...
    expect(c.disconnected.length).toBe(r.wafer.sites.length); // ... but nothing reaches the frame
    expect(held(r, specAt(4500)).status).toBe('fail');
  });

  it('fails for a single grid whose struts are removed, and names it', () => {
    const r = build(4500);
    const k = r.struts!.struts.find((s) => s.kind === 'spoke')!.sites[0];
    r.struts = { ...r.struts!, struts: r.struts!.struts.filter((s) => !s.sites.includes(k)) };
    const c = strutConnectivity(r.wafer, r.struts!.struts, profile, [3009 / 2]);
    expect(c.disconnected).toEqual([r.wafer.sites[k].id]);
    expect(held(r, specAt(4500)).detail).toContain(r.wafer.sites[k].id);
  });

  it('a spoke that stops inside the red field does not count', () => {
    const r = build(4500);
    const spoke = r.struts!.struts.find((s) => s.kind === 'spoke')!;
    const p = r.wafer.sites[spoke.sites[0]];
    const ux = (spoke.pts[1][0] - spoke.pts[0][0]) / (spoke.length! - (1504.5 - 149.5));
    const uy = (spoke.pts[1][1] - spoke.pts[0][1]) / (spoke.length! - (1504.5 - 149.5));
    const short = { ...spoke, pts: strut(p.x, p.y, ux, uy, 1355, 1700, profile.waferField.bridgeWidth / 2) };
    const c = strutConnectivity(r.wafer, [short], profile, [3009 / 2]);
    expect(c.floating).toBe(1);
  });
});
