// The wafer "field" around the grids (Ruby: hull = merged Voronoi hexagons
// of all grid sites, field = hull.sized(moat)). Built without booleans:
//
//   * Each site's Voronoi cell is a pointy-topped hexagon (Ruby voronoi_hex,
//     with RC_HALF snapped to 1 nm so neighbouring cells share edges exactly).
//   * The hull outline = all hexagon edges that are not shared by two cells.
//   * The moat (hull grown by `moat`) = union of convex pieces: one rectangle
//     outside every outline edge plus a mitre quad at every convex corner.
//     Together with the hexagons this is exactly KLayout's sized() for the
//     60° corners a hexagon hull has (mitred, not cut).
import type { Pt } from '../types.ts';
import { toDbu } from '../units.ts';

export interface HullLattice {
  /** Grid pitch P. */
  pitch: number;
  /** Half the hexagon circumradius, snapped to 1 nm (Ruby RC_HALF). */
  rcHalf: number;
}

/** Pointy-topped Voronoi hexagon of one site, counter-clockwise. */
export function voronoiHex(cx: number, cy: number, lat: HullLattice): Pt[] {
  const rc = 2 * lat.rcHalf;
  const hp = lat.pitch / 2;
  return [
    [cx, cy - rc],
    [cx + hp, cy - lat.rcHalf],
    [cx + hp, cy + lat.rcHalf],
    [cx, cy + rc],
    [cx - hp, cy + lat.rcHalf],
    [cx - hp, cy - lat.rcHalf],
  ];
}

const key = (p: Pt) => `${toDbu(p[0])},${toDbu(p[1])}`;

/**
 * Hull outline loops (outer boundary counter-clockwise, holes clockwise):
 * hexagon edges that appear only once (shared edges cancel).
 */
export function hullOutline(sites: readonly Pt[], lat: HullLattice): Pt[][] {
  const edges = new Map<string, { a: Pt; b: Pt }>();
  for (const [x, y] of sites) {
    const hex = voronoiHex(x, y, lat);
    for (let k = 0; k < 6; k++) {
      const a = hex[k];
      const b = hex[(k + 1) % 6];
      const rev = `${key(b)}>${key(a)}`;
      if (edges.has(rev)) edges.delete(rev);
      else edges.set(`${key(a)}>${key(b)}`, { a, b });
    }
  }
  // Chain the remaining edges into loops.
  const byStart = new Map<string, { a: Pt; b: Pt }[]>();
  for (const e of edges.values()) {
    const k = key(e.a);
    if (!byStart.has(k)) byStart.set(k, []);
    byStart.get(k)!.push(e);
  }
  const used = new Set<{ a: Pt; b: Pt }>();
  const loops: Pt[][] = [];
  for (const first of edges.values()) {
    if (used.has(first)) continue;
    const loop: Pt[] = [];
    let e = first;
    while (!used.has(e)) {
      used.add(e);
      loop.push(e.a);
      const next = (byStart.get(key(e.b)) ?? []).find((n) => !used.has(n));
      if (!next) break;
      e = next;
    }
    loops.push(loop);
  }
  return loops;
}

/** Outward unit normal of edge a -> b of a counter-clockwise loop (interior on the left). */
function outwardNormal(a: Pt, b: Pt): Pt {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const l = Math.hypot(dx, dy);
  return [dy / l, -dx / l];
}

/**
 * Convex pieces that, together with the hull hexagons, make up the hull grown
 * by d with mitred corners: a rectangle outside each outline edge and a mitre
 * quad at each convex corner.
 */
export function moatPieces(loops: readonly Pt[][], d: number): Pt[][] {
  const pieces: Pt[][] = [];
  for (const loop of loops) {
    const n = loop.length;
    for (let k = 0; k < n; k++) {
      const a = loop[k];
      const b = loop[(k + 1) % n];
      const c = loop[(k + 2) % n];
      const n1 = outwardNormal(a, b);
      pieces.push([a, b, [b[0] + d * n1[0], b[1] + d * n1[1]], [a[0] + d * n1[0], a[1] + d * n1[1]]]);
      // Corner at b between a->b and b->c.
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (cross > 1e-9) {
        const n2 = outwardNormal(b, c);
        const s = d / (1 + n1[0] * n2[0] + n1[1] * n2[1]);
        const miter: Pt = [b[0] + s * (n1[0] + n2[0]), b[1] + s * (n1[1] + n2[1])];
        pieces.push([b, [b[0] + d * n1[0], b[1] + d * n1[1]], miter, [b[0] + d * n2[0], b[1] + d * n2[1]]]);
      }
    }
  }
  return pieces;
}

/**
 * The grown outline as polygons (each edge moved out by d, neighbouring
 * offset lines intersected). Valid while the growth does not close any
 * notch of the hull, which holds for hexagon hulls with d < pitch / 2.
 */
export function offsetOutline(loops: readonly Pt[][], d: number): Pt[][] {
  return loops.map((loop) => {
    const n = loop.length;
    const out: Pt[] = [];
    for (let k = 0; k < n; k++) {
      const a = loop[(k + n - 1) % n];
      const b = loop[k];
      const c = loop[(k + 1) % n];
      const n1 = outwardNormal(a, b);
      const n2 = outwardNormal(b, c);
      const s = d / (1 + n1[0] * n2[0] + n1[1] * n2[1]);
      out.push([b[0] + s * (n1[0] + n2[0]), b[1] + s * (n1[1] + n2[1])]);
    }
    return out;
  });
}

export interface WaferField {
  lattice: HullLattice;
  /** One hexagon per site, same order as the sites. */
  hexes: Pt[][];
  outline: Pt[][];
  /** Convex moat pieces outside the hull. */
  moat: Pt[][];
  /** Grown outline (the field boundary). */
  fieldOutline: Pt[][];
  moatWidth: number;
}

export function waferField(sites: readonly Pt[], lat: HullLattice, moat: number): WaferField {
  const outline = hullOutline(sites, lat);
  return {
    lattice: lat,
    hexes: sites.map(([x, y]) => voronoiHex(x, y, lat)),
    outline,
    moat: moatPieces(outline, moat),
    fieldOutline: offsetOutline(outline, moat),
    moatWidth: moat,
  };
}
