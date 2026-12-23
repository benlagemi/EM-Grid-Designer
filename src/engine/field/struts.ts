// Bridges and perimeter spokes (Ruby mask scripts, step 4).
//
// Between the grids layer 1 is removed ("red"). Each grid is held by white
// struts (no layer) that are subtracted from the red field:
//   * bridges between a grid and its occupied DIAGONAL neighbours (never the
//     horizontal ones), BRIDGE width wide, from strutDepth inside one gold
//     disc to strutDepth inside the other, so they span the actual gap at any
//     grid spacing and grid diameter (Ruby: midpoint ± 365 µm at 3440 µm,
//     i.e. from r = 1355 µm = 1504.5 - 149.5 in each grid);
//   * spokes towards every empty neighbour position of an edge grid: from
//     strutDepth inside the disc (Ruby spoke_start 1355 µm) out until the spoke has fully left the red
//     area (field minus alignment windows). Spokes that would pass a foreign
//     grid or get longer than spokeMax are skipped (Ruby reach / clear_at).
import type { Pt } from '../types.ts';
import type { ProcessProfile } from '../profile.ts';
import type { WaferLayout } from '../wafer.ts';
import { keepOutPolygon } from '../marks.ts';
import { pointInPolygon } from '../geometry/polygon.ts';

export interface StrutShape {
  pts: Pt[];
  kind: 'bridge' | 'spoke';
  /** Indices (into wafer.sites) of the grid(s) it holds. */
  sites: number[];
  /** Spoke length from the grid centre (spokes only). */
  length?: number;
}

export interface StrutResult {
  struts: StrutShape[];
  bridges: number;
  spokes: number;
  skipped: number;
  /** Spokes whose red area along the strut is not one connected run (Ruby drops such stray pieces). */
  strayWarnings: number;
}

/** Quad from t0 to t1 along unit-ish direction u around (cx, cy), half width hw (Ruby strut). */
export function strut(cx: number, cy: number, ux: number, uy: number, t0: number, t1: number, hw: number): Pt[] {
  const px = -uy;
  const py = ux;
  return [
    [cx + t0 * ux + hw * px, cy + t0 * uy + hw * py],
    [cx + t1 * ux + hw * px, cy + t1 * uy + hw * py],
    [cx + t1 * ux - hw * px, cy + t1 * uy - hw * py],
    [cx + t0 * ux - hw * px, cy + t0 * uy - hw * py],
  ];
}

function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax;
  const vy = by - ay;
  const l2 = vx * vx + vy * vy;
  const t = l2 === 0 ? 0 : Math.min(1, Math.max(0, ((px - ax) * vx + (py - ay) * vy) / l2));
  return Math.hypot(px - ax - t * vx, py - ay - t * vy);
}

export type Edge = [number, number, number, number];

function edgesOf(poly: readonly Pt[]): Edge[] {
  return poly.map((p, k) => {
    const q = poly[(k + 1) % poly.length];
    return [p[0], p[1], q[0], q[1]];
  });
}

/** Parameters t > t0 where the ray (x, y) + t·u crosses an edge. */
function rayHits(x: number, y: number, ux: number, uy: number, t0: number, edges: Edge[]): number[] {
  const ts: number[] = [];
  for (const [ax, ay, bx, by] of edges) {
    const ex = bx - ax;
    const ey = by - ay;
    const den = ux * ey - uy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((ax - x) * ey - (ay - y) * ex) / den;
    const s = ((ax - x) * uy - (ay - y) * ux) / den;
    if (t > t0 && s >= -1e-9 && s <= 1 + 1e-9) ts.push(t);
  }
  return ts.sort((a, b) => a - b);
}

/**
 * The red target (layer 1 removed): field minus the alignment windows, where
 * a window is its square minus the keep-out around nearby grids. Outside red
 * the foil is kept and runs on to the frame.
 */
export function redArea(wafer: WaferLayout, profile: ProcessProfile): { inRed: (x: number, y: number) => boolean; edges: Edge[] } {
  const fieldR = wafer.gridFootprintR;
  const gridGap = profile.alignmentMarks.gridGap;
  const field = wafer.field.fieldOutline;
  const windows = wafer.marks.map((m) => {
    const keep = wafer.sites
      .filter((s) => {
        const dx = Math.max(m.window[0] - s.x, 0, s.x - m.window[2]);
        const dy = Math.max(m.window[1] - s.y, 0, s.y - m.window[3]);
        return Math.hypot(dx, dy) < fieldR + gridGap + 1;
      })
      .map((s) => keepOutPolygon(s.x, s.y, fieldR, gridGap));
    return { w: m.window, keep };
  });
  const inRed = (x: number, y: number) =>
    field.some((f) => pointInPolygon(x, y, f)) &&
    !windows.some(
      ({ w, keep }) => x > w[0] && x < w[2] && y > w[1] && y < w[3] && !keep.some((k) => pointInPolygon(x, y, k)),
    );
  const edges: Edge[] = [
    ...field.flatMap(edgesOf),
    ...windows.flatMap(({ w, keep }) => [
      ...edgesOf([[w[0], w[1]], [w[2], w[1]], [w[2], w[3]], [w[0], w[3]]]),
      ...keep.flatMap(edgesOf),
    ]),
  ];
  return { inRed, edges };
}

/** Is the segment a-b entirely outside red? Splits it at the red boundary and tests each piece. */
function segmentClear(a: Pt, b: Pt, inRed: (x: number, y: number) => boolean, edges: Edge[]): boolean {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
  if (len === 0) return !inRed(a[0], a[1]);
  const vx = (b[0] - a[0]) / len;
  const vy = (b[1] - a[1]) / len;
  const cuts = [0, ...rayHits(a[0], a[1], vx, vy, -1e-9, edges).filter((t) => t < len), len];
  for (let k = 0; k + 1 < cuts.length; k++) {
    const t = (cuts[k] + cuts[k + 1]) / 2;
    if (cuts[k + 1] - cuts[k] > 1e-9 && inRed(a[0] + t * vx, a[1] + t * vy)) return false;
  }
  return true;
}

export interface Connectivity {
  /** Per site: connected to the frame through bridges and spokes. */
  connected: boolean[];
  /** Ids of the grids that are not connected to the frame. */
  disconnected: string[];
  /** Struts that do not touch what they should hold (bridge end outside a disc, spoke not reaching the foil outside). */
  floating: number;
}

/**
 * Geometric connectivity, independent of how the struts were built: a bridge
 * counts only if each end (both corners) lies inside the gold disc of its
 * grid; a spoke only if its inner end lies inside its grid's disc and its
 * outer end lies fully outside red (on the foil that runs to the frame).
 * Every grid must reach the frame through such links: the struts hold the
 * grids until release and carry the plating current.
 *
 * @param discR gold disc radius per design (index = site.design).
 */
export function strutConnectivity(
  wafer: WaferLayout,
  struts: readonly StrutShape[],
  profile: ProcessProfile,
  discR: readonly number[],
): Connectivity {
  const n = wafer.sites.length;
  const FRAME = n;
  const parent = Array.from({ length: n + 1 }, (_, k) => k);
  const find = (k: number): number => (parent[k] === k ? k : (parent[k] = find(parent[k])));
  const join = (a: number, b: number) => (parent[find(a)] = find(b));
  const inDisc = (k: number, ...pts: Pt[]) => {
    const s = wafer.sites[k];
    const R = discR[s.design] ?? discR[0];
    return pts.every((p) => Math.hypot(p[0] - s.x, p[1] - s.y) < R);
  };
  let red: ReturnType<typeof redArea> | null = null;
  let floating = 0;
  for (const st of struts) {
    // strut(): pts[0], pts[3] are the start corners, pts[1], pts[2] the end corners.
    const [a0, a1, b1, b0] = st.pts;
    if (st.kind === 'bridge') {
      const [p, q] = st.sites;
      if (q !== undefined && inDisc(p, a0, b0) && inDisc(q, a1, b1)) join(p, q);
      else floating++;
    } else {
      red ??= redArea(wafer, profile);
      if (inDisc(st.sites[0], a0, b0) && segmentClear(a1, b1, red.inRed, red.edges)) join(st.sites[0], FRAME);
      else floating++;
    }
  }
  const connected = wafer.sites.map((_, k) => find(k) === find(FRAME));
  return { connected, disconnected: wafer.sites.filter((_, k) => !connected[k]).map((s) => s.id), floating };
}

/** Where a strut starts, measured from the grid centre: strutDepth inside the gold disc of radius discR. */
export function strutStart(discR: number, profile: ProcessProfile): number {
  return Math.max(0, discR - profile.waferField.strutDepth);
}

/**
 * @param discR gold disc radius per design (index = site.design).
 */
export function buildStruts(wafer: WaferLayout, profile: ProcessProfile, discR: readonly number[]): StrutResult {
  const B = profile.waferField;
  const P = wafer.pitch;
  const PY = wafer.rowPitch;
  const hbw = B.bridgeWidth / 2;
  const startOf = (k: number) => strutStart(discR[wafer.sites[k].design] ?? discR[0], profile);
  const fieldR = wafer.gridFootprintR;

  const siteXY = (i: number, j: number): Pt => [i * P + (Math.abs(j) % 2 === 1 ? P / 2 : 0), j * PY];
  // Ruby neighbours: the first two are the horizontal pair.
  const neighbours = (i: number, j: number): [number, number][] => {
    const s = Math.abs(j) % 2 === 0 ? -1 : 1;
    return [[i + 1, j], [i - 1, j], [i, j + 1], [i + s, j + 1], [i, j - 1], [i + s, j - 1]];
  };
  const occupied = new Map<string, number>();
  wafer.sites.forEach((s, k) => occupied.set(`${s.i},${s.j}`, k));

  const { inRed, edges: redEdges } = redArea(wafer, profile);

  // Only edges near a spoke's corridor matter (speed).
  let local: Edge[] = redEdges;
  const corridor = (x: number, y: number, ux: number, uy: number) => {
    const r = hbw + 1;
    const x2 = x + (B.spokeMax + B.spokeStep) * ux;
    const y2 = y + (B.spokeMax + B.spokeStep) * uy;
    const [bx0, bx1] = [Math.min(x, x2) - r, Math.max(x, x2) + r];
    const [by0, by1] = [Math.min(y, y2) - r, Math.max(y, y2) + r];
    local = redEdges.filter(
      ([ax, ay, bx, by]) => Math.max(ax, bx) >= bx0 && Math.min(ax, bx) <= bx1 && Math.max(ay, by) >= by0 && Math.min(ay, by) <= by1,
    );
  };

  /** First t > t0 where the ray leaves or enters the red target (a real boundary crossing). */
  const rayExit = (x: number, y: number, ux: number, uy: number, t0: number): number | null => {
    for (const t of rayHits(x, y, ux, uy, t0, local)) {
      const d = 1e-6;
      if (inRed(x + (t - d) * ux, y + (t - d) * uy) !== inRed(x + (t + d) * ux, y + (t + d) * uy)) return t;
    }
    return null;
  };

  /** Is the width-wise cross-section at distance t entirely outside red? (Ruby clear_at) */
  const clearAt = (x: number, y: number, ux: number, uy: number, t: number) => {
    const px = -uy;
    const py = ux;
    const ax = x + t * ux + hbw * px;
    const ay = y + t * uy + hbw * py;
    const bx = x + t * ux - hbw * px;
    const by = y + t * uy - hbw * py;
    const len = Math.hypot(bx - ax, by - ay);
    const vx = (bx - ax) / len;
    const vy = (by - ay) / len;
    const cuts = [0, ...rayHits(ax, ay, vx, vy, -1e-9, local).filter((s) => s < len), len];
    for (let k = 0; k + 1 < cuts.length; k++) {
      const s = (cuts[k] + cuts[k + 1]) / 2;
      if (cuts[k + 1] - cuts[k] > 1e-9 && inRed(ax + s * vx, ay + s * vy)) return false;
    }
    return true;
  };

  const reach = (x: number, y: number, ux: number, uy: number, t0: number): number | null => {
    corridor(x, y, ux, uy);
    const px = -uy;
    const py = ux;
    const k = B.spokeProbeLines;
    let t = -Infinity;
    for (let m = 0; m < k; m++) {
      const o = hbw * ((2 * m) / (k - 1) - 1);
      const e = rayExit(x + o * px, y + o * py, ux, uy, t0);
      if (e === null) return null;
      t = Math.max(t, e);
    }
    while (!clearAt(x, y, ux, uy, t) && t <= B.spokeMax) t += B.spokeStep;
    return t;
  };

  const out: StrutResult = { struts: [], bridges: 0, spokes: 0, skipped: 0, strayWarnings: 0 };
  wafer.sites.forEach((p, pk) => {
    const t0 = startOf(pk);
    neighbours(p.i, p.j).forEach(([ni, nj], k) => {
      const [nx, ny] = siteXY(ni, nj);
      const ux = (nx - p.x) / P;
      const uy = (ny - p.y) / P;
      const q = occupied.get(`${ni},${nj}`);
      if (q !== undefined) {
        if (k < 2) return; // diagonal bridges only
        if (p.i > ni || (p.i === ni && p.j > nj)) return; // each pair once
        // From t0 inside this grid to startOf(q) inside the neighbour (P apart).
        out.struts.push({ kind: 'bridge', sites: [pk, q], pts: strut(p.x, p.y, ux, uy, t0, P - startOf(q), hbw) });
        out.bridges++;
        return;
      }
      const t = reach(p.x, p.y, ux, uy, t0);
      const crosses =
        t !== null &&
        wafer.sites.some(
          (o, ok) => ok !== pk && segDist(o.x, o.y, p.x + t0 * ux, p.y + t0 * uy, p.x + t * ux, p.y + t * uy) < fieldR + hbw,
        );
      if (t === null || t > B.spokeMax || crosses) {
        out.skipped++;
        return;
      }
      // Ruby keeps only the red part connected to the grid; warn if the centre
      // line leaves red and comes back before the spoke end.
      let state = true;
      let changes = 0;
      for (let s = t0; s <= t; s += 25) {
        const r = inRed(p.x + s * ux, p.y + s * uy);
        if (r !== state) changes++;
        state = r;
      }
      if (changes > 1) out.strayWarnings++;
      out.struts.push({ kind: 'spoke', sites: [pk], pts: strut(p.x, p.y, ux, uy, t0, t, hbw), length: t });
      out.spokes++;
    });
  });
  return out;
}
