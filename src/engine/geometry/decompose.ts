// Two small, exact region operations, so the engine needs no boolean library:
//
//   rectilinearDifference(A, B) - union(A) minus union(B) for axis-aligned
//     rectangles, as non-overlapping rectangles (coordinate compression).
//   rectMinusConvex(rect, polys) - a rectangle minus convex polygons, as
//     non-overlapping trapezoids in vertical slabs.
//
// Pieces from both share their edges exactly (same floating-point inputs), so
// they merge without gaps after rounding.
import type { Pt } from '../types.ts';

/** [x1, y1, x2, y2] with x1 < x2, y1 < y2. */
export type Rect = [number, number, number, number];

const inside = (r: Rect, x: number, y: number) => x > r[0] && x < r[2] && y > r[1] && y < r[3];

/**
 * union(plus) minus union(minus), as rectangles. Cells of the compressed
 * coordinate grid are merged into maximal vertical runs, then identical
 * neighbouring runs are merged horizontally.
 */
export function rectilinearDifference(plus: Rect[], minus: Rect[]): Rect[] {
  const xs = uniqSorted([...plus, ...minus].flatMap((r) => [r[0], r[2]]));
  const ys = uniqSorted([...plus, ...minus].flatMap((r) => [r[1], r[3]]));
  // Runs per x slab: list of [y1, y2].
  const runs: [number, number][][] = [];
  for (let i = 0; i + 1 < xs.length; i++) {
    const mx = (xs[i] + xs[i + 1]) / 2;
    const col: [number, number][] = [];
    let start: number | null = null;
    for (let j = 0; j + 1 < ys.length; j++) {
      const my = (ys[j] + ys[j + 1]) / 2;
      const filled = plus.some((r) => inside(r, mx, my)) && !minus.some((r) => inside(r, mx, my));
      if (filled && start === null) start = ys[j];
      if (!filled && start !== null) {
        col.push([start, ys[j]]);
        start = null;
      }
    }
    if (start !== null) col.push([start, ys[ys.length - 1]]);
    runs.push(col);
  }
  const out: Rect[] = [];
  let i = 0;
  while (i < runs.length) {
    let k = i + 1;
    while (k < runs.length && sameRuns(runs[i], runs[k])) k++;
    for (const [y1, y2] of runs[i]) out.push([xs[i], y1, xs[k], y2]);
    i = k;
  }
  return out;
}

function sameRuns(a: [number, number][], b: [number, number][]) {
  return a.length === b.length && a.every((r, k) => r[0] === b[k][0] && r[1] === b[k][1]);
}

function uniqSorted(v: number[]): number[] {
  const s = [...new Set(v)].sort((a, b) => a - b);
  return s;
}

/** y-range of a convex polygon on the vertical line x, or null if it misses. */
function verticalSpan(poly: readonly Pt[], x: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let k = 0; k < poly.length; k++) {
    const [ax, ay] = poly[k];
    const [bx, by] = poly[(k + 1) % poly.length];
    if ((ax <= x && x <= bx) || (bx <= x && x <= ax)) {
      const y = ax === bx ? null : ay + ((x - ax) * (by - ay)) / (bx - ax);
      if (y === null) {
        lo = Math.min(lo, ay, by);
        hi = Math.max(hi, ay, by);
      } else {
        lo = Math.min(lo, y);
        hi = Math.max(hi, y);
      }
    }
  }
  return lo <= hi ? [lo, hi] : null;
}

/**
 * Free intervals of [y1, y2] at x after removing the polygons' spans, given
 * as a list of [bottom, top]. Overlapping spans are merged.
 */
function freeIntervals(polys: readonly (readonly Pt[])[], x: number, y1: number, y2: number): [number, number][] {
  const spans: [number, number][] = [];
  for (const p of polys) {
    const s = verticalSpan(p, x);
    if (s) spans.push([Math.max(y1, s[0]), Math.min(y2, s[1])]);
  }
  spans.sort((a, b) => a[0] - b[0]);
  const free: [number, number][] = [];
  let y = y1;
  for (const [lo, hi] of spans) {
    if (hi < lo) continue; // span entirely outside [y1, y2]
    if (lo > y) free.push([y, lo]);
    y = Math.max(y, hi);
  }
  if (y < y2) free.push([y, y2]);
  return free;
}

/**
 * rect minus the union of convex polygons, as trapezoids. Slab boundaries are
 * placed at every polygon vertex and every crossing of a polygon edge with
 * the rectangle's top or bottom, so all boundaries are straight inside a slab.
 * Where the number of free intervals still differs between the two sides of
 * a slab (two polygons touching inside it) the slab is split further.
 */
export function rectMinusConvex(rect: Rect, polys: readonly (readonly Pt[])[]): Pt[][] {
  const [x1, y1, x2, y2] = rect;
  const hits = polys.filter((p) => {
    const xs = p.map((q) => q[0]);
    const ys = p.map((q) => q[1]);
    return Math.max(...xs) > x1 && Math.min(...xs) < x2 && Math.max(...ys) > y1 && Math.min(...ys) < y2;
  });
  if (!hits.length) return [rectPoly(rect)];

  const breaks = new Set<number>([x1, x2]);
  for (const p of hits) {
    for (let k = 0; k < p.length; k++) {
      const [ax, ay] = p[k];
      const [bx, by] = p[(k + 1) % p.length];
      if (ax > x1 && ax < x2) breaks.add(ax);
      for (const yl of [y1, y2]) {
        if ((ay - yl) * (by - yl) < 0) {
          const x = ax + ((yl - ay) * (bx - ax)) / (by - ay);
          if (x > x1 && x < x2) breaks.add(x);
        }
      }
    }
  }
  const xs = [...breaks].sort((a, b) => a - b);
  const out: Pt[][] = [];
  const slab = (xa: number, xb: number, depth: number) => {
    // Only polygons that cover the slab interior count at its edges (a
    // polygon whose vertical edge lies on xa belongs to the slab on the other side).
    const xm = (xa + xb) / 2;
    const present = hits.filter((p) => verticalSpan(p, xm) !== null);
    const fa = freeIntervals(present, xa, y1, y2);
    const fb = freeIntervals(present, xb, y1, y2);
    const fm = freeIntervals(present, xm, y1, y2);
    if ((fa.length !== fm.length || fb.length !== fm.length) && depth < 40 && xb - xa > 1e-6) {
      slab(xa, xm, depth + 1);
      slab(xm, xb, depth + 1);
      return;
    }
    // Pair intervals by their position at the slab middle.
    for (const [mlo, mhi] of fm) {
      const a = closest(fa, mlo, mhi);
      const b = closest(fb, mlo, mhi);
      const pts: Pt[] = [];
      const push = (p: Pt) => {
        const last = pts[pts.length - 1];
        if (!last || last[0] !== p[0] || last[1] !== p[1]) pts.push(p);
      };
      push([xa, a[0]]);
      push([xb, b[0]]);
      push([xb, b[1]]);
      push([xa, a[1]]);
      if (pts.length >= 3) out.push(pts);
    }
  };
  for (let k = 0; k + 1 < xs.length; k++) slab(xs[k], xs[k + 1], 0);
  return out;
}

/** The interval of `list` that overlaps [lo, hi] most (a degenerate one at a tip). */
function closest(list: [number, number][], lo: number, hi: number): [number, number] {
  let best = list[0] ?? [lo, lo];
  let score = -Infinity;
  for (const iv of list) {
    const s = Math.min(iv[1], hi) - Math.max(iv[0], lo);
    if (s > score) {
      score = s;
      best = iv;
    }
  }
  return best;
}

export function rectPoly([x1, y1, x2, y2]: Rect): Pt[] {
  return [
    [x1, y1],
    [x2, y1],
    [x2, y2],
    [x1, y2],
  ];
}
