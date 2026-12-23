import { describe, expect, it } from 'vitest';
import { defaultDesign, defaultSpec, frameDefaultsFor, loadSpec, validateSpec, type DesignSpec } from './spec.ts';
import { buildDesign, CELL } from './build.ts';
import { countInstances, flattenLayer } from './library.ts';
import type { ProcessProfile } from './profile.ts';
import profileJson from '../config/process-profile.json';
import { maxRadius, pointInPolygon } from './geometry/polygon.ts';

const profile = profileJson as unknown as ProcessProfile;

function multi(n: number, size = '4in'): DesignSpec {
  const s = defaultSpec();
  s.wafer.size = size;
  s.designs = Array.from({ length: n }, (_, k) => defaultDesign(`Design ${'ABC'[k]}`));
  // make the designs differ
  if (n > 1) s.designs[1].grid.mesh = { type: 'hex', pitch: 59, bar: 9 };
  if (n > 2) s.designs[2].grid.mesh = { type: 'bars', bar: 50, slot: 80 };
  return s;
}

describe('wafer sectors (Ruby design_for)', { timeout: 60_000 }, () => {
  it('3 designs on 4": 201 / 195 / 200 grids, as in the Ruby masks', () => {
    const r = buildDesign(multi(3), profile);
    expect(r.wafer.sectors.counts).toEqual([201, 195, 200]);
    expect(r.wafer.sectors.lineGap).toBeGreaterThan(570); // >= P/6 from every line
    // Spot checks against the Ruby mask-2 grid CSV (X2 = design 0, X3 = 1, X4 = 2).
    const byId = new Map(r.wafer.sites.map((s) => [s.id, s.design]));
    expect([byId.get('G001'), byId.get('G002'), byId.get('G100'), byId.get('G299'), byId.get('G400'), byId.get('G596')]).toEqual([
      1, 1, 0, 1, 1, 2,
    ]);
  });

  it('places each design\'s own grid cell, counted by instances', () => {
    const r = buildDesign(multi(3), profile);
    expect(r.designs.map((d) => d.cell)).toEqual(['GRID_A', 'GRID_B', 'GRID_C']);
    r.designs.forEach((d, k) => expect(countInstances(r.library, CELL.wafer, d.cell)).toBe(r.wafer.sectors.counts[k]));
    expect(r.stats.gridCount).toBe(596);
    expect(r.stats.holesOnWafer).toBe(r.designs.reduce((a, d) => a + d.stats.holesPerGrid * d.stats.gridCount, 0));
  });

  it('2 designs: A left, B right of a vertical line', () => {
    const r = buildDesign(multi(2), profile);
    const [c0, c1] = r.wafer.sectors.counts;
    expect(c0 + c1).toBe(596);
    // starts 90° and 270°: design A is the left half, B the right half
    for (const s of r.wafer.sites) expect(s.design).toBe(s.x < r.wafer.sectors.centre[0] ? 0 : 1);
  });

  it.each(['2in', '6in'])('works on %s', (size) => {
    const r = buildDesign(multi(3, size), profile);
    expect(r.wafer.sectors.counts.every((c) => c > 0)).toBe(true);
    expect(r.wafer.sectors.counts.reduce((a, b) => a + b, 0)).toBe(r.wafer.sites.length);
  });
});

describe('design ID dots', () => {
  it('none with a single design', () => {
    const r = buildDesign(defaultSpec(), profile);
    expect(r.grid.idDots).toHaveLength(0);
    expect(r.designs[0].cell).toBe('GRID');
  });

  it('design k gets k + 1 dots at each of the three angles, inside the rim, cut out of layer 2', () => {
    const r = buildDesign(multi(3), profile, { gridOnly: false });
    r.designs.forEach((d, k) => {
      expect(d.grid.idDots).toHaveLength(3 * (k + 1));
      const mesh = flattenLayer(r.library, d.cell, 'mesh');
      for (const dot of d.grid.idDots) {
        const r0 = Math.min(...dot.map(([x, y]) => Math.hypot(x, y)));
        expect(r0).toBeGreaterThan(d.grid.meshR);
        expect(maxRadius(dot)).toBeLessThan(d.grid.outerR);
        const cx = dot.reduce((a, p) => a + p[0], 0) / dot.length;
        const cy = dot.reduce((a, p) => a + p[1], 0) / dot.length;
        // no gold anywhere inside the dot (mesh shapes must not reach into it)
        const rd = profile.designId.dotDiameter / 2 - 0.5;
        for (let q = 0; q < 48; q++) {
          const t = (q / 48) * 2 * Math.PI;
          for (const f of [0, 0.5, 1]) {
            expect(mesh.some((p) => pointInPolygon(cx + f * rd * Math.cos(t), cy + f * rd * Math.sin(t), p))).toBe(false);
          }
        }
        const rr = Math.hypot(cx, cy);
        const out = (profile.designId.dotDiameter / 2 + 5) / rr;
        const a = Math.atan2(cy, cx) + (k === 0 ? out : 0);
        if (k === 0) expect(mesh.some((p) => pointInPolygon(rr * Math.cos(a), rr * Math.sin(a), p))).toBe(true);
      }
      // the dots are on layer 1 of the grid cell
      const cell = r.library.cells.find((c) => c.name === d.cell)!;
      expect(cell.boundaries.filter((b) => b.layer === 'holes')).toHaveLength(3 * (k + 1) + d.grid.rimText.length);
    });
  });
});

describe('spec version 2', () => {
  it('migrates version-1 specs', () => {
    const d = defaultDesign();
    const v1 = { version: 1, name: 'old', grid: d.grid, film: d.film, wafer: { size: '4in', pitch: 3440 } };
    const v2 = loadSpec(v1);
    expect(v2.version).toBe(2);
    expect(v2.designs).toHaveLength(1);
    expect(validateSpec(v2, profile)).toEqual([]);
  });

  it('fabrication route: old specs load as photomask, the choice round-trips, bad values fail', () => {
    const old = { ...defaultSpec() } as Partial<DesignSpec>;
    delete old.fabrication;
    expect(loadSpec(JSON.parse(JSON.stringify(old))).fabrication).toBe('photomask');
    const m = { ...defaultSpec(), fabrication: 'maskless' as const };
    expect(loadSpec(JSON.parse(JSON.stringify(m))).fabrication).toBe('maskless');
    expect(validateSpec(m, profile)).toEqual([]);
    expect(validateSpec({ ...m, fabrication: 'mla' as never }, profile).map((i) => i.path)).toContain('fabrication');
    expect(frameDefaultsFor('photomask')).toEqual({ ring: true, labels: true });
    expect(frameDefaultsFor('maskless')).toEqual({ ring: false, labels: false });
  });

  it('requires 1-3 designs sharing one grid diameter', () => {
    const s = multi(2);
    s.designs[1].grid.diameter = 3000;
    expect(validateSpec(s, profile).map((i) => i.path)).toContain('designs.1.grid.diameter');
    const t = multi(3);
    t.designs.push(defaultDesign());
    expect(validateSpec(t, profile).map((i) => i.path)).toContain('designs');
  });
});
