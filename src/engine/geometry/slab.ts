// Exact region decomposition for boolean combinations of CONVEX polygons,
// without a polygon-clipping library (decision 1 / 10 in CLAUDE.md).
//
// The plane is cut into vertical slabs at every polygon vertex. Inside a slab
// each convex polygon covers one y-interval bounded by two straight edges.
// Where two of those edges cross inside a slab, the slab is split exactly at
// the crossing, so inside every final slab the order of all edges is fixed and
// the region is a list of trapezoids whose sides are the original edges.
// Neighbouring trapezoids that continue each other are merged into larger
// x-monotone polygons. The pieces never overlap and share their edges exactly.
import type { Pt } from '../types.ts';

export type Region =
  | { poly: readonly Pt[] } // convex polygon, any orientation
  | { union: Region[] }
  | { inter: Region[] }
  | { diff: [Region, Region] };

interface Line {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
const at = (l: Line, x: number) => l.y0 + ((x - l.x0) * (l.y1 - l.y0)) / (l.x1 - l.x0);

interface Leaf {
  pts: readonly Pt[];
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  /** Non-vertical edges as left-to-right lines, sorted by x0 (built on first use). */
  chains?: { lines: Line[] };
  /** Per-slab cache. */
  cacheX?: number;
  cacheIv?: Iv | null;
}

type Node =
  | { leaf: Leaf }
  | { union: Node[] }
  | { inter: Node[] }
  | { diff: [Node, Node] };

/** An interval of the slab: bottom and top boundary lines. */
interface Iv {
  lo: Line;
  hi: Line;
}

const EPS = 1e-9;

function toNode(r: Region, leaves: Leaf[]): Node {
  if ('poly' in r) {
    const xs = r.poly.map((p) => p[0]);
    const ys = r.poly.map((p) => p[1]);
    const leaf = { pts: r.poly, x0: Math.min(...xs), x1: Math.max(...xs), y0: Math.min(...ys), y1: Math.max(...ys) };
    leaves.push(leaf);
    return { leaf };
  }
  if ('union' in r) return { union: r.union.map((c) => toNode(c, leaves)) };
  if ('inter' in r) return { inter: r.inter.map((c) => toNode(c, leaves)) };
  return { diff: [toNode(r.diff[0], leaves), toNode(r.diff[1], leaves)] };
}

/** x-range in which the region can be non-empty. */
function xRange(n: Node): [number, number] {
  if ('leaf' in n) return [n.leaf.x0, n.leaf.x1];
  if ('union' in n) {
    const rs = n.union.map(xRange);
    return [Math.min(...rs.map((r) => r[0])), Math.max(...rs.map((r) => r[1]))];
  }
  if ('inter' in n) {
    const rs = n.inter.map(xRange);
    return [Math.max(...rs.map((r) => r[0])), Math.min(...rs.map((r) => r[1]))];
  }
  return xRange(n.diff[0]);
}

/** Bottom and top edge of a convex leaf over the open slab (xa, xb), or null. */
function leafLines(leaf: Leaf, xa: number, xb: number): Iv | null {
  if (leaf.x0 > xa + EPS || leaf.x1 < xb - EPS) return null;
  const xm = (xa + xb) / 2;
  if (leaf.cacheX === xm) return leaf.cacheIv!;
  if (!leaf.chains) {
    const lines: Line[] = [];
    const p = leaf.pts;
    for (let k = 0; k < p.length; k++) {
      const [ax, ay] = p[k];
      const [bx, by] = p[(k + 1) % p.length];
      if (ax === bx) continue;
      lines.push(ax < bx ? { x0: ax, y0: ay, x1: bx, y1: by } : { x0: bx, y0: by, x1: ax, y1: ay });
    }
    lines.sort((a, b) => a.x0 - b.x0);
    leaf.chains = { lines };
  }
  // A convex polygon has at most two edges over xm: binary search for the
  // first edge whose x0 <= xm, then look at the few around it.
  const L = leaf.chains.lines;
  let a = 0;
  let b = L.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if (L[m].x0 <= xm) a = m + 1;
    else b = m;
  }
  let lo: Line | null = null;
  let hi: Line | null = null;
  let loV = Infinity;
  let hiV = -Infinity;
  // Edges covering xm have x0 <= xm < x1; with sorted x0 they are among the
  // last edges before index a. A convex polygon has exactly two of them, but
  // the other chain's edge can start much earlier, so scan back until two are found.
  let found = 0;
  for (let k = a - 1; k >= 0 && found < 2; k--) {
    const l = L[k];
    if (l.x1 < xm) continue;
    found++;
    const v = at(l, xm);
    if (v < loV) {
      loV = v;
      lo = l;
    }
    if (v > hiV) {
      hiV = v;
      hi = l;
    }
  }
  const iv = !lo || !hi || hiV - loV <= EPS ? null : { lo, hi };
  leaf.cacheX = xm;
  leaf.cacheIv = iv;
  return iv;
}

/** Interval-set operations at the slab middle xm (edge order is fixed in the slab). */
function evalNode(n: Node, xa: number, xb: number, xm: number): Iv[] {
  if ('leaf' in n) {
    const iv = leafLines(n.leaf, xa, xb);
    return iv ? [iv] : [];
  }
  if ('union' in n) {
    const all = n.union.flatMap((c) => evalNode(c, xa, xb, xm)).sort((a, b) => at(a.lo, xm) - at(b.lo, xm));
    const out: Iv[] = [];
    for (const iv of all) {
      const last = out[out.length - 1];
      if (last && at(iv.lo, xm) <= at(last.hi, xm) + EPS) {
        if (at(iv.hi, xm) > at(last.hi, xm)) last.hi = iv.hi;
      } else out.push({ ...iv });
    }
    return out;
  }
  if ('inter' in n) {
    let acc = evalNode(n.inter[0], xa, xb, xm);
    for (const c of n.inter.slice(1)) acc = intersect(acc, evalNode(c, xa, xb, xm), xm);
    return acc;
  }
  const a = evalNode(n.diff[0], xa, xb, xm);
  if (!a.length) return a;
  return subtract(a, evalNode(n.diff[1], xa, xb, xm), xm);
}

function intersect(A: Iv[], B: Iv[], xm: number): Iv[] {
  const out: Iv[] = [];
  let i = 0;
  let j = 0;
  while (i < A.length && j < B.length) {
    const lo = at(A[i].lo, xm) >= at(B[j].lo, xm) ? A[i].lo : B[j].lo;
    const hi = at(A[i].hi, xm) <= at(B[j].hi, xm) ? A[i].hi : B[j].hi;
    if (at(hi, xm) - at(lo, xm) > EPS) out.push({ lo, hi });
    if (at(A[i].hi, xm) < at(B[j].hi, xm)) i++;
    else j++;
  }
  return out;
}

function subtract(A: Iv[], B: Iv[], xm: number): Iv[] {
  const out: Iv[] = [];
  for (const a of A) {
    let lo = a.lo;
    for (const b of B) {
      if (at(b.hi, xm) <= at(lo, xm) + EPS) continue;
      if (at(b.lo, xm) >= at(a.hi, xm) - EPS) break;
      if (at(b.lo, xm) - at(lo, xm) > EPS) out.push({ lo, hi: b.lo });
      lo = b.hi;
      if (at(lo, xm) >= at(a.hi, xm) - EPS) break;
    }
    if (at(a.hi, xm) - at(lo, xm) > EPS) out.push({ lo, hi: a.hi });
  }
  return out;
}

/** x positions strictly inside (xa, xb) where two of the given lines cross. */
function crossings(lines: Line[], xa: number, xb: number): number[] {
  const xs: number[] = [];
  for (let i = 0; i < lines.length; i++) {
    for (let j = i + 1; j < lines.length; j++) {
      const da = at(lines[i], xa) - at(lines[j], xa);
      const db = at(lines[i], xb) - at(lines[j], xb);
      if ((da > EPS && db < -EPS) || (da < -EPS && db > EPS)) {
        const x = xa + ((xb - xa) * da) / (da - db);
        if (x > xa + EPS && x < xb - EPS) xs.push(x);
      }
    }
  }
  return [...new Set(xs)].sort((a, b) => a - b);
}

export interface DecomposeOptions {
  /** Close a merged piece once it has this many vertices (GDS limit 8190). */
  maxVertices?: number;
}

/** Decompose a region into non-overlapping polygons (counter-clockwise). */
export function decompose(region: Region, opt: DecomposeOptions = {}): Pt[][] {
  const maxV = opt.maxVertices ?? 4000;
  const leaves: Leaf[] = [];
  const root = toNode(region, leaves);
  const [X0, X1] = xRange(root);
  if (!(X1 > X0)) return [];
  const xs = new Set<number>([X0, X1]);
  for (const l of leaves) for (const [x] of l.pts) if (x > X0 && x < X1) xs.add(x);
  const breaks = [...xs].sort((a, b) => a - b);

  const out: Pt[][] = [];
  interface Piece {
    lower: Pt[];
    upper: Pt[];
  }
  let open: Piece[] = [];
  const close = (p: Piece) => {
    const poly = [...p.lower, ...[...p.upper].reverse()];
    // drop repeated points (degenerate ends)
    const clean = poly.filter((q, k) => {
      const r = poly[(k + 1) % poly.length];
      return !(Math.abs(q[0] - r[0]) < EPS && Math.abs(q[1] - r[1]) < EPS);
    });
    if (clean.length >= 3) out.push(clean);
  };
  const push = (chain: Pt[], p: Pt) => {
    // keep chains free of collinear middle points
    const n = chain.length;
    if (n >= 2) {
      const [ax, ay] = chain[n - 2];
      const [bx, by] = chain[n - 1];
      const cross = (bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax);
      const scale = Math.hypot(bx - ax, by - ay) * Math.hypot(p[0] - ax, p[1] - ay);
      if (Math.abs(cross) <= 1e-12 * scale) chain[n - 1] = p;
      else chain.push(p);
    } else chain.push(p);
  };

  const emitSlab = (xa: number, xb: number, ivs: Iv[]) => {
    const next: Piece[] = [];
    const used = new Set<Piece>();
    for (const iv of ivs) {
      const la = at(iv.lo, xa);
      const ha = at(iv.hi, xa);
      const lb = at(iv.lo, xb);
      const hb = at(iv.hi, xb);
      const cont = open.find((p) => {
        if (used.has(p)) return false;
        const pl = p.lower[p.lower.length - 1];
        const pu = p.upper[p.upper.length - 1];
        return Math.abs(pl[0] - xa) < EPS && Math.abs(pl[1] - la) < 1e-7 && Math.abs(pu[1] - ha) < 1e-7;
      });
      let piece: Piece;
      if (cont && cont.lower.length + cont.upper.length < maxV) {
        used.add(cont);
        piece = cont;
      } else {
        piece = { lower: [[xa, la]], upper: [[xa, ha]] };
      }
      push(piece.lower, [xb, lb]);
      push(piece.upper, [xb, hb]);
      next.push(piece);
    }
    for (const p of open) if (!next.includes(p)) close(p);
    open = next;
  };

  const byX0 = [...leaves].sort((a, b) => a.x0 - b.x0);
  let next = 0;
  let live: Leaf[] = [];
  const process = (xa: number, xb: number, depth: number) => {
    while (next < byX0.length && byX0[next].x0 <= xa + EPS) live.push(byX0[next++]);
    live = live.filter((l) => l.x1 >= xb - EPS);
    const active: Line[] = [];
    for (const l of live) {
      const iv = leafLines(l, xa, xb);
      if (iv) active.push(iv.lo, iv.hi);
    }
    const cx = depth < 4 ? crossings(active, xa, xb) : [];
    if (cx.length) {
      let x = xa;
      for (const c of [...cx, xb]) {
        if (c - x > EPS) process(x, c, depth + 1);
        x = c;
      }
      return;
    }
    emitSlab(xa, xb, evalNode(root, xa, xb, (xa + xb) / 2));
  };

  for (let k = 0; k + 1 < breaks.length; k++) {
    if (breaks[k + 1] - breaks[k] > EPS) process(breaks[k], breaks[k + 1], 0);
  }
  for (const p of open) close(p);
  return out;
}

/** Bounding box [x0, y0, x1, y1] of a point list. */
export function bbox(pts: readonly Pt[]): [number, number, number, number] {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const [x, y] of pts) {
    if (x < x0) x0 = x;
    if (x > x1) x1 = x;
    if (y < y0) y0 = y;
    if (y > y1) y1 = y;
  }
  return [x0, y0, x1, y1];
}

export const boxesOverlap = (a: readonly number[], b: readonly number[]) =>
  a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
