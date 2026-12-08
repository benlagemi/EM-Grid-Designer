import { describe, expect, it } from 'vitest';
import { defaultSpec } from '../spec.ts';
import { buildDesign, CELL } from '../build.ts';
import type { ProcessProfile } from '../profile.ts';
import type { Cell, Pt } from '../types.ts';
import profileJson from '../../config/process-profile.json';
import { circle, pointInPolygon, translate } from '../geometry/polygon.ts';
import { keepOutPolygon } from '../marks.ts';

const profile = profileJson as unknown as ProcessProfile;

/** Flatten the FIELD* and FRAME cells placed in the wafer. */
function waferLayers(cells: Cell[]) {
  const byName = new Map(cells.map((c) => [c.name, c]));
  const top = byName.get(CELL.wafer)!;
  const l1: Pt[][] = [];
  const l2: Pt[][] = [];
  for (const r of top.refs) {
    if (!r.cell.startsWith('FIELD') && r.cell !== 'FRAME' && r.cell !== 'LABEL') continue;
    for (const b of byName.get(r.cell)!.boundaries) (b.layer === 'holes' ? l1 : l2).push(translate(b.pts, r.at[0], r.at[1]));
  }
  return { l1, l2 };
}

describe.each(['2in', '4in', '6in'])('wafer layers (%s)', (size) => {
  const spec = defaultSpec();
  spec.wafer.size = size;
  const r = buildDesign(spec, profile);
  const w = r.wafer;
  const { l1, l2 } = waferLayers(r.library.cells);
  const footR = w.gridFootprintR;
  const sites = w.sites.map((s) => [s.x, s.y] as Pt);
  const discs = sites.map(([x, y]) => circle(x, y, footR, 256));
  const keep = sites.map(([x, y]) => keepOutPolygon(x, y, footR, profile.alignmentMarks.gridGap));
  const near = (x: number, y: number, list: Pt[][], c: Pt[]) =>
    list.filter((_, k) => Math.hypot(c[k][0] - x, c[k][1] - y) < footR + 200).some((p) => pointInPolygon(x, y, p));
  const inField = (x: number, y: number) =>
    pointInPolygon(x, y, w.field.fieldOutline[0]);
  const inWindow = (x: number, y: number) =>
    w.marks.some((m) => x > m.window[0] && x < m.window[2] && y > m.window[1] && y < m.window[3]);
  const inWinReg = (x: number, y: number) => inWindow(x, y) && !near(x, y, keep, sites);
  const hb = (() => {
    const pts = w.field.outline.flat();
    const d = profile.waferField.framePad;
    return [Math.min(...pts.map((p) => p[0])) - d, Math.min(...pts.map((p) => p[1])) - d, Math.max(...pts.map((p) => p[0])) + d, Math.max(...pts.map((p) => p[1])) + d];
  })();
  const struts = r.struts!.struts.map((t) => t.pts);
  const inStrut = (x: number, y: number) => struts.some((p) => pointInPolygon(x, y, p));
  const exp1 = (x: number, y: number) => inField(x, y) && !near(x, y, discs, sites) && !inWinReg(x, y) && !inStrut(x, y);
  const exp2 = (x: number, y: number) => x > hb[0] && x < hb[2] && y > hb[1] && y < hb[3] && !inField(x, y) && !inWindow(x, y);
  const boxed = (polys: Pt[][]) =>
    polys.map((p) => {
      const xs = p.map((q) => q[0]);
      const ys = p.map((q) => q[1]);
      return { p, b: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
    });
  const b1 = boxed(l1);
  const b2 = boxed(l2);
  const hits = (polys: ReturnType<typeof boxed>, x: number, y: number) =>
    polys.filter(({ p, b }) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && pointInPolygon(x, y, p)).length;

  it('layer 1 = field - hole fields - bridges - spokes - mark windows; layer 2 = frame - field - windows (sampled, disjoint)', () => {
    let seed = 21;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    const pts: Pt[] = [];
    for (let k = 0; k < 800; k++) pts.push([hb[0] + rnd() * (hb[2] - hb[0]), hb[1] + rnd() * (hb[3] - hb[1])]);
    // near grid edges, the field outline and the windows
    for (let k = 0; k < 600; k++) {
      const [x, y] = sites[Math.floor(rnd() * sites.length)];
      const a = rnd() * 2 * Math.PI;
      const rr = footR - 20 + rnd() * 300;
      pts.push([x + rr * Math.cos(a), y + rr * Math.sin(a)]);
    }
    const L = w.field.fieldOutline[0];
    for (let k = 0; k < 600; k++) {
      const v = L[Math.floor(rnd() * L.length)];
      pts.push([v[0] + (rnd() - 0.5) * 400, v[1] + (rnd() - 0.5) * 400]);
    }
    for (const p of struts.slice(0, 300)) {
      const cx = p.reduce((a, q) => a + q[0], 0) / 4;
      const cy = p.reduce((a, q) => a + q[1], 0) / 4;
      pts.push([cx + (rnd() - 0.5) * 900, cy + (rnd() - 0.5) * 900]);
    }
    for (const m of w.marks) for (let k = 0; k < 150; k++) pts.push([m.window[0] - 200 + rnd() * 3400, m.window[1] - 200 + rnd() * 3400]);
    let compared = 0;
    for (const [x, y] of pts) {
      // label text is tested separately
      if (r.frame!.labelBoxes.some((lb) => x >= lb[0] - 1 && x <= lb[2] + 1 && y >= lb[1] - 1 && y <= lb[3] + 1)) continue;
      const ok = [[0.01, 0], [-0.01, 0], [0, 0.01], [0, -0.01]].every(
        ([dx, dy]) => exp1(x + dx, y + dy) === exp1(x, y) && exp2(x + dx, y + dy) === exp2(x, y),
      );
      if (!ok) continue;
      compared++;
      expect(hits(b1, x, y), `layer 1 at (${x}, ${y})`).toBe(exp1(x, y) ? 1 : 0);
      expect(hits(b2, x, y), `layer 2 at (${x}, ${y})`).toBe(exp2(x, y) ? 1 : 0);
    }
    expect(compared).toBeGreaterThan(2000);
  }, 60_000);

  it('interior grids share one field cell (hierarchy)', () => {
    const top = r.library.cells.find((c) => c.name === CELL.wafer)!;
    const shared = top.refs.filter((x) => x.cell.startsWith('FIELD_B'));
    expect(shared.length).toBeGreaterThan(w.sites.length / 2);
    const flat = r.library.cells.find((c) => c.name === 'FIELD')!;
    expect(flat.boundaries.length).toBeLessThan(2000);
  });
});

describe('bridges and spokes (4", Ruby log: 1129 bridges, 186 spokes 1625 - 2730 um, 0 skipped)', () => {
  const r = buildDesign(defaultSpec(), profile);
  const s = r.struts!;
  it('reproduces the Ruby counts and spoke lengths', () => {
    expect(s.bridges).toBe(1129);
    expect(s.spokes).toBe(186);
    expect(s.skipped).toBe(0);
    expect(s.strayWarnings).toBe(0);
    const L = s.struts.filter((x) => x.kind === 'spoke').map((x) => x.length!);
    expect(Math.round(Math.min(...L))).toBe(1625);
    expect(Math.round(Math.max(...L))).toBe(2730);
  });

  it('bridges join diagonal neighbours only and every grid is held', () => {
    const held = new Set<number>();
    for (const t of s.struts) {
      t.sites.forEach((k) => held.add(k));
      if (t.kind !== 'bridge') continue;
      const [a, b] = t.sites.map((k) => r.wafer.sites[k]);
      expect(Math.abs(a.j - b.j)).toBe(1); // never two grids in the same row
      const w = Math.hypot(t.pts[0][0] - t.pts[3][0], t.pts[0][1] - t.pts[3][1]);
      // Ruby divides the neighbour vector by P although the diagonal distance is
      // not exactly P (RC_HALF is snapped), so the width is 285 µm within 0.1 nm.
      expect(Math.abs(w - profile.waferField.bridgeWidth)).toBeLessThan(1e-3);
    }
    expect(held.size).toBe(r.wafer.sites.length);
  });
});
