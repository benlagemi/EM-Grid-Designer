// Anti-sliver step for the layer-1 field, matching the Ruby scripts'
// l1_field.sized(-s).sized(s) (s = waferField antiSliver, 1 µm) without a
// boolean library.
//
// What KLayout's opening does to this kind of region:
//  * At a convex corner with interior angle α < 90° it cuts the tip off.
//    Shrinking moves the apex inward by s / sin(α/2); growing back (mode 2,
//    bend > 90°) joins the two offset edge ends, each extended by s along its
//    edge, with a straight chord. The tip removed from the original apex has
//    height h = s / sin(α/2) - s (sin(α/2) + cos(α/2)) along the bisector
//    (0 for α >= 90°).
//  * Bands narrower than 2 s disappear.
//  * Reflex corners and corners >= 90° stay as they are.
// The layer-1 field is "field outline minus convex obstacles minus windows",
// so its acute corners can only sit where boundaries of two different shapes
// cross, and thin bands only between two different shapes' edges. Both are
// found here and returned as small convex obstacles to subtract.
import type { Pt } from '../types.ts';
import { pointInPolygon } from '../geometry/polygon.ts';

/** A boundary shape of the layer-1 field. */
export interface Shape {
  pts: Pt[];
  kind: 'outline' | 'obstacle' | 'window' | 'keepout';
  /** Shapes that belong together (a window and its keep-outs). */
  group?: number;
}

export interface AntiSliverResult {
  /** Convex polygons to subtract from the layer-1 field. */
  cuts: Pt[][];
  /** Acute corners trimmed. */
  corners: Pt[];
  /** Thin bands (narrower than 2 s) removed: centre and width. */
  bands: { at: Pt; width: number }[];
  /** Narrow red bands or gaps still left below the limits, for the checks. */
  narrow: { at: Pt; width: number; kind: 'feature' | 'gap' }[];
}

interface Seg {
  ax: number;
  ay: number;
  bx: number;
  by: number;
  shape: number;
}

/** Uniform grid over segments and shapes for local queries. */
class Grid<T> {
  private cells = new Map<number, T[]>();
  private size: number;
  constructor(size: number) {
    this.size = size;
  }
  private key(i: number, j: number) {
    return (i + 1048576) * 2097152 + (j + 1048576);
  }
  add(item: T, x0: number, y0: number, x1: number, y1: number) {
    const s = this.size;
    for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++) {
      for (let j = Math.floor(y0 / s); j <= Math.floor(y1 / s); j++) {
        const k = this.key(i, j);
        let c = this.cells.get(k);
        if (!c) this.cells.set(k, (c = []));
        c.push(item);
      }
    }
  }
  /** Add along a segment (cells the segment passes, grown by r) instead of its whole box. */
  addSegment(item: T, ax: number, ay: number, bx: number, by: number, r: number) {
    for (const [x, y] of walk(ax, ay, bx, by, this.size)) this.add(item, x - r, y - r, x + r, y + r);
  }
  nearSegment(ax: number, ay: number, bx: number, by: number, r: number): Set<T> {
    const out = new Set<T>();
    for (const [x, y] of walk(ax, ay, bx, by, this.size)) for (const t of this.near(x - r, y - r, x + r, y + r)) out.add(t);
    return out;
  }
  near(x0: number, y0: number, x1: number, y1: number): Set<T> {
    const out = new Set<T>();
    const s = this.size;
    for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++) {
      for (let j = Math.floor(y0 / s); j <= Math.floor(y1 / s); j++) {
        for (const t of this.cells.get(this.key(i, j)) ?? []) out.add(t);
      }
    }
    return out;
  }
}

/** Points along a segment, at most half a grid cell apart (both ends included). */
function walk(ax: number, ay: number, bx: number, by: number, cell: number): Pt[] {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (cell / 2)));
  const out: Pt[] = [];
  for (let k = 0; k <= n; k++) out.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  return out;
}

function segIntersection(a: Seg, b: Seg): Pt | null {
  const rx = a.bx - a.ax;
  const ry = a.by - a.ay;
  const sx = b.bx - b.ax;
  const sy = b.by - b.ay;
  const den = rx * sy - ry * sx;
  if (Math.abs(den) < 1e-12) return null;
  const qx = b.ax - a.ax;
  const qy = b.ay - a.ay;
  const t = (qx * sy - qy * sx) / den;
  const u = (qx * ry - qy * rx) / den;
  if (t < -1e-12 || t > 1 + 1e-12 || u < -1e-12 || u > 1 + 1e-12) return null;
  return [a.ax + t * rx, a.ay + t * ry];
}

function closestPoints(a: Seg, b: Seg): { p: Pt; q: Pt; d: number } {
  // Minimum over the four endpoint-to-segment distances (segments do not cross).
  const proj = (px: number, py: number, s: Seg): Pt => {
    const vx = s.bx - s.ax;
    const vy = s.by - s.ay;
    const l2 = vx * vx + vy * vy;
    const t = l2 === 0 ? 0 : Math.min(1, Math.max(0, ((px - s.ax) * vx + (py - s.ay) * vy) / l2));
    return [s.ax + t * vx, s.ay + t * vy];
  };
  let best = { p: [a.ax, a.ay] as Pt, q: proj(a.ax, a.ay, b), d: Infinity };
  const cand: [Pt, Pt][] = [
    [[a.ax, a.ay], proj(a.ax, a.ay, b)],
    [[a.bx, a.by], proj(a.bx, a.by, b)],
    [proj(b.ax, b.ay, a), [b.ax, b.ay]],
    [proj(b.bx, b.by, a), [b.bx, b.by]],
  ];
  for (const [p, q] of cand) {
    const d = Math.hypot(p[0] - q[0], p[1] - q[1]);
    if (d < best.d) best = { p, q, d };
  }
  return best;
}

export interface AntiSliverInput {
  shapes: Shape[];
  /** Size of the opening (Ruby FIELD anti_sliver), µm. */
  s: number;
  /** Limits for the leftovers report (process profile). */
  minFeature: number;
  minSpacing: number;
}

export function antiSliver(inp: AntiSliverInput): AntiSliverResult {
  const { shapes, s } = inp;
  const reach = Math.max(2 * s, inp.minFeature, inp.minSpacing) + 1;

  // Shapes in a grid for membership queries.
  const boxes = shapes.map((sh) => {
    const xs = sh.pts.map((p) => p[0]);
    const ys = sh.pts.map((p) => p[1]);
    return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  });
  const shapeGrid = new Grid<number>(200);
  shapes.forEach((sh, k) => {
    if (sh.kind !== 'outline') shapeGrid.add(k, ...(boxes[k] as [number, number, number, number]));
  });
  const outlines = shapes.map((sh, k) => (sh.kind === 'outline' ? k : -1)).filter((k) => k >= 0);
  const inside = (k: number, x: number, y: number) => {
    const b = boxes[k];
    return x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3] && pointInPolygon(x, y, shapes[k].pts);
  };
  /** Is (x, y) in the layer-1 field (outline - obstacles - (window - keep-outs))? */
  const inRed = (x: number, y: number): boolean => {
    if (!outlines.some((k) => inside(k, x, y))) return false;
    const near = [...shapeGrid.near(x, y, x, y)];
    if (near.some((k) => shapes[k].kind === 'obstacle' && inside(k, x, y))) return false;
    for (const k of near) {
      const sh = shapes[k];
      if (sh.kind !== 'window' || !inside(k, x, y)) continue;
      const kept = near.some((j) => shapes[j].kind === 'keepout' && shapes[j].group === sh.group && inside(j, x, y));
      if (!kept) return false;
    }
    return true;
  };

  // Boundary segments in a grid. Obstacles that are circles (hole fields) only
  // matter where another shape comes near, so their segments are indexed only
  // there; everything else is indexed fully.
  const segs: Seg[] = [];
  // Boxes of the edges of every non-round shape (edge by edge: the field
  // outline spans the whole wafer).
  const others = new Grid<[number, number, number, number]>(100);
  shapes.forEach((sh) => {
    if (sh.kind === 'obstacle' && sh.pts.length > 8) return;
    for (let i = 0; i < sh.pts.length; i++) {
      const [ax, ay] = sh.pts[i];
      const [bx, by] = sh.pts[(i + 1) % sh.pts.length];
      const b: [number, number, number, number] = [Math.min(ax, bx) - reach, Math.min(ay, by) - reach, Math.max(ax, bx) + reach, Math.max(ay, by) + reach];
      others.addSegment(b, ax, ay, bx, by, reach);
    }
  });
  shapes.forEach((sh, k) => {
    const round = sh.kind === 'obstacle' && sh.pts.length > 8;
    for (let i = 0; i < sh.pts.length; i++) {
      const [ax, ay] = sh.pts[i];
      const [bx, by] = sh.pts[(i + 1) % sh.pts.length];
      if (round) {
        const hit = [...others.near(Math.min(ax, bx), Math.min(ay, by), Math.max(ax, bx), Math.max(ay, by))].some(
          (b) => Math.max(ax, bx) >= b[0] && Math.min(ax, bx) <= b[2] && Math.max(ay, by) >= b[1] && Math.min(ay, by) <= b[3],
        );
        if (!hit) continue;
      }
      segs.push({ ax, ay, bx, by, shape: k });
    }
  });
  const segGrid = new Grid<number>(25);
  segs.forEach((sg, i) => segGrid.addSegment(i, sg.ax, sg.ay, sg.bx, sg.by, reach));

  const res: AntiSliverResult = { cuts: [], corners: [], bands: [], narrow: [] };
  const crossings = new Grid<Pt>(25);
  const seenPair = new Set<string>();

  for (let i = 0; i < segs.length; i++) {
    const a = segs[i];
    const cand = segGrid.nearSegment(a.ax, a.ay, a.bx, a.by, 0);
    for (const j of cand) {
      if (j <= i) continue;
      const b = segs[j];
      if (b.shape === a.shape) continue;
      const key = `${i},${j}`;
      if (seenPair.has(key)) continue;
      seenPair.add(key);
      const x = segIntersection(a, b);
      if (!x) continue;
      crossings.add(x, x[0], x[1], x[0], x[1]);
      // Sectors around the crossing: directions along both segments.
      const da: Pt = [a.bx - a.ax, a.by - a.ay];
      const db: Pt = [b.bx - b.ax, b.by - b.ay];
      const la = Math.hypot(da[0], da[1]);
      const lb = Math.hypot(db[0], db[1]);
      const ua: Pt = [da[0] / la, da[1] / la];
      const ub: Pt = [db[0] / lb, db[1] / lb];
      const rays: Pt[] = [ua, ub, [-ua[0], -ua[1]], [-ub[0], -ub[1]]];
      // order rays by angle
      rays.sort((p, q) => Math.atan2(p[1], p[0]) - Math.atan2(q[1], q[0]));
      const eps = 1e-4;
      const sectors = rays.map((r, k) => {
        const r2 = rays[(k + 1) % 4];
        const bis: Pt = [r[0] + r2[0], r[1] + r2[1]];
        const bl = Math.hypot(bis[0], bis[1]);
        const red = bl > 1e-12 && inRed(x[0] + (eps * bis[0]) / bl, x[1] + (eps * bis[1]) / bl);
        let ang = Math.atan2(r2[1], r2[0]) - Math.atan2(r[1], r[0]);
        if (ang <= 0) ang += 2 * Math.PI;
        return { r, r2, red, ang };
      });
      const reds = sectors.filter((t) => t.red);
      if (reds.length !== 1) continue;
      const t = reds[0];
      if (t.ang >= Math.PI / 2 - 1e-9) continue;
      // Tip removed by sized(-s).sized(s) at this acute corner.
      const half = t.ang / 2;
      const h = s / Math.sin(half) - s * (Math.sin(half) + Math.cos(half));
      // Ignore sub-nanometre tips (corners a hair under 90°): invisible at the 1 nm grid.
      if (h < 1e-3) continue;
      // Along each ray the cut cannot reach past the end of its edge (a thin
      // wedge between two nearly parallel edges is removed only where it exists).
      const reachAlong = (r: Pt) => {
        let best = Infinity;
        for (const sg of [a, b]) {
          for (const [ex, ey] of [[sg.ax, sg.ay], [sg.bx, sg.by]]) {
            const dx = ex - x[0];
            const dy = ey - x[1];
            const along = dx * r[0] + dy * r[1];
            if (along > 1e-9 && Math.abs(dx * r[1] - dy * r[0]) < 1e-6 * Math.max(1, along)) best = Math.min(best, along);
          }
        }
        return best;
      };
      const L = Math.min(h / Math.cos(half), reachAlong(t.r), reachAlong(t.r2));
      res.cuts.push([x, [x[0] + L * t.r[0], x[1] + L * t.r[1]], [x[0] + L * t.r2[0], x[1] + L * t.r2[1]]]);
      res.corners.push(x);
    }
  }

  // Thin bands and narrow gaps between two different shapes' edges that do not cross.
  const nearCrossing = (m: Pt, r: number) =>
    [...crossings.near(m[0] - r, m[1] - r, m[0] + r, m[1] + r)].some((c) => Math.hypot(c[0] - m[0], c[1] - m[1]) < r);
  for (const key of seenPair) {
    const [i, j] = key.split(',').map(Number);
    const a = segs[i];
    const b = segs[j];
    if (segIntersection(a, b)) continue;
    const { p, q, d } = closestPoints(a, b);
    if (d < 1e-6 || d >= reach - 1) continue;
    const m: Pt = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    // near a crossing the two edges form a corner, not a band
    if (nearCrossing(m, 2 * d + 2 * s)) continue;
    const red = inRed(m[0], m[1]);
    if (red && d < 2 * s) {
      // remove the band: hull of the parts of both edges closer than 2 s
      const part = (sg: Seg, other: Seg): Pt[] => {
        const pts: Pt[] = [];
        for (let k = 0; k <= 20; k++) {
          const tt = k / 20;
          const px = sg.ax + tt * (sg.bx - sg.ax);
          const py = sg.ay + tt * (sg.by - sg.ay);
          const pp = closestPoints({ ax: px, ay: py, bx: px, by: py, shape: -1 }, other);
          if (pp.d < 2 * s) pts.push([px, py]);
        }
        return pts.length ? [pts[0], pts[pts.length - 1]] : [];
      };
      const hull = convexHull([...part(a, b), ...part(b, a)]);
      if (hull.length >= 3) res.cuts.push(hull);
      res.bands.push({ at: m, width: d });
    } else if (red && d < inp.minFeature) {
      res.narrow.push({ at: m, width: d, kind: 'feature' });
    } else if (!red && d < inp.minSpacing && inRed(p[0] + (p[0] - m[0]) * 0.01, p[1] + (p[1] - m[1]) * 0.01)) {
      res.narrow.push({ at: m, width: d, kind: 'gap' });
    }
  }
  return res;
}

function convexHull(pts: Pt[]): Pt[] {
  const p = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower: Pt[] = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 0) lower.pop();
    lower.push(q);
  }
  const upper: Pt[] = [];
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 0) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
}
