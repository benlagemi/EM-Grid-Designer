// Radial grid (layer 2): a solid hub, concentric rings and straight spokes,
// inside the solid rim. Built from overlapping simple shapes, no booleans.
//
// Definition (agreed with Ben, all REVIEW):
//   * all bars (rings and spokes) have the same width `bar`;
//   * solid hub of radius hubRadius;
//   * ring centre lines at hubRadius + k * ringSpacing (250, 400, 550 ... µm
//     for hub 100, spacing 150), but no ring centre closer than ringSpacing/2
//     to the mesh radius, so the last band of windows reaches the rim;
//   * 8 spokes from the hub: straight bars centred on radial lines (so each
//     window side is a line offset bar/2 from the radial line);
//   * at each ring: if the next band's windows would be wider than
//     2 * ringSpacing at their outer edge (arc between the spoke bars), the
//     spokes double; the new spokes start on that ring's centre line, midway
//     between the existing ones.
//   * Edge windows: every window is a whole annular sector (the last band
//     ends on the mesh radius), so the keep rule of the other meshes ("inside
//     the mesh radius") keeps them all.
//
// Shapes: hub polygon, ring pieces, one rectangle per spoke (clipped inside
// the rim) and a thin edge ring from the mesh radius into the rim, so the last
// band ends at the mesh radius and not at the rim's outer-chord polygon. Curved
// gold edges are polygons whose vertices lie on the circle on the window side
// and outside it on the other, so the gold never falls short of its nominal
// width; window polygons have their vertices on the true circles.
import type { Pt } from '../types.ts';
import type { RadialMesh } from '../spec.ts';
import { circle, circleVertexCount, clipConvex, signedArea } from './polygon.ts';
import type { MeshBuild, MeshOptions } from './mesh.ts';

/** Max distance between a curved edge's chords and the true circle, µm. */
export const RADIAL_SAG = 0.01;
const CLIP_VERTICES = 512;
/** Ring pieces per ring. */
const RING_PIECES = 16;
export const INITIAL_SPOKES = 8;

export interface RadialBand {
  /** Inner and outer radius of the band's windows. */
  rIn: number;
  rOut: number;
  /** Number of spokes crossing the band. */
  spokes: number;
}

export interface RadialLayout {
  /** Ring centre radii, inner to outer. */
  rings: number[];
  /** Window bands, from the hub out to the mesh radius. */
  bands: RadialBand[];
  /** Where the spokes double: the new total and the radius the new spokes start at. */
  doublings: { spokes: number; startR: number }[];
  /** Smallest window opening, µm: band depth or width between the spoke bars at the inner edge. */
  minWindow: number;
  /** Set when the definition cannot be built (spokes merge at a band's inner edge, ...). */
  issue?: string;
}

/** Arc length between neighbouring spoke bars at radius r (N spokes of width w). */
export function windowArc(r: number, spokes: number, bar: number): number {
  if (bar / 2 >= r) return -Infinity;
  return r * ((2 * Math.PI) / spokes - 2 * Math.asin(bar / (2 * r)));
}

export function radialLayout(mesh: RadialMesh, meshR: number): RadialLayout {
  const { bar: w, ringSpacing: s, hubRadius: h } = mesh;
  const rings: number[] = [];
  for (let k = 1; h + k * s <= meshR - s / 2 + 1e-9; k++) rings.push(h + k * s);
  const bands: RadialBand[] = [];
  const doublings: RadialLayout['doublings'] = [];
  let n = INITIAL_SPOKES;
  let issue: string | undefined;
  for (let b = 0; b <= rings.length; b++) {
    const rIn = b === 0 ? h : rings[b - 1] + w / 2;
    const rOut = b === rings.length ? meshR : rings[b] - w / 2;
    if (b > 0) {
      let grew = false;
      while (windowArc(rOut, n, w) > 2 * s && n < 4096) {
        n *= 2;
        grew = true;
      }
      if (grew) doublings.push({ spokes: n, startR: rings[b - 1] });
    }
    if (rOut <= rIn) issue ??= 'rings leave no window: ring spacing must be larger than the bar width';
    else if (windowArc(rIn, n, w) <= 0) {
      issue ??= b === 0 ? 'spokes merge at the hub: increase the hub radius' : 'spokes merge at a ring: increase the ring spacing';
    }
    bands.push({ rIn, rOut, spokes: n });
  }
  if (h >= meshR) issue = 'the hub fills the mesh: hub radius must be smaller than the mesh radius';
  const minWindow = Math.min(...bands.map((b) => Math.min(b.rOut - b.rIn, windowArc(b.rIn, b.spokes, w))));
  return { rings, bands, doublings, minWindow, issue };
}

/** Points on the circle of radius r from angle a0 to a1 (inclusive), with chords within RADIAL_SAG. */
function arc(r: number, a0: number, a1: number): Pt[] {
  const step = 2 * Math.acos(1 - Math.min(RADIAL_SAG / r, 1));
  const m = Math.max(1, Math.ceil(Math.abs(a1 - a0) / step));
  const pts: Pt[] = [];
  for (let i = 0; i <= m; i++) {
    const a = a0 + ((a1 - a0) * i) / m;
    pts.push([r * Math.cos(a), r * Math.sin(a)]);
  }
  return pts;
}

/**
 * Window between spokes at angles phi and phi + 2π/N, from rIn to rOut, with
 * its edges offset by `grow` (positive = larger): radii rIn - grow and
 * rOut + grow (capped at `capR`), sides at bar/2 - grow from the radial lines.
 */
export function radialWindow(phi: number, spokes: number, rIn: number, rOut: number, bar: number, grow = 0, capR = Infinity): Pt[] {
  const half = bar / 2 - grow;
  const ri = rIn - grow;
  const ro = Math.min(rOut + grow, capR);
  const phi2 = phi + (2 * Math.PI) / spokes;
  const inner = arc(ri, phi + Math.asin(half / ri), phi2 - Math.asin(half / ri));
  const outer = arc(ro, phi2 - Math.asin(half / ro), phi + Math.asin(half / ro));
  return [...inner, ...outer];
}

/**
 * Ring of radii [r0, r1] in pieces. Inner vertices lie on r0 (chords inside
 * it); outer vertices lie on r1, or with pushOut just outside it so the
 * chords reach r1.
 */
function ringPieces(r0: number, r1: number, pushOut: boolean): Pt[][] {
  const n = Math.ceil(circleVertexCount(r1, RADIAL_SAG, 64, 8192) / RING_PIECES) * RING_PIECES;
  const inR = r0;
  const outR = pushOut ? r1 / Math.cos(Math.PI / n) : r1;
  const per = n / RING_PIECES;
  const pieces: Pt[][] = [];
  const at = (r: number, j: number): Pt => [r * Math.cos((2 * Math.PI * j) / n), r * Math.sin((2 * Math.PI * j) / n)];
  for (let p = 0; p < RING_PIECES; p++) {
    const j0 = p * per;
    const j1 = j0 + per + 1; // one segment of overlap with the next piece
    const pts: Pt[] = [];
    for (let j = j0; j <= j1; j++) pts.push(at(outR, j));
    for (let j = j1; j >= j0; j--) pts.push(at(inR, j));
    pieces.push(pts);
  }
  return pieces;
}

export function buildRadial(mesh: RadialMesh, opt: MeshOptions): MeshBuild {
  const { meshRadius: IN_R, clipRadius } = opt;
  const lay = radialLayout(mesh, IN_R);
  const w = mesh.bar;
  const clipPoly = circle(0, 0, clipRadius, CLIP_VERTICES);
  const boundaries: MeshBuild['boundaries'] = [];
  const gold = (pts: Pt[]) => boundaries.push({ layer: 'mesh', pts: signedArea(pts) < 0 ? pts.reverse() : pts });

  // Hub: vertices outside h so the chords reach the hub radius.
  const nh = circleVertexCount(mesh.hubRadius, RADIAL_SAG, 64, 8192);
  gold(circle(0, 0, mesh.hubRadius / Math.cos(Math.PI / nh), nh));
  // Rings: both edges face windows; inner edge on its circle (chords inside, ring wider),
  // outer edge outside its circle (chords reach it).
  for (const r of lay.rings) for (const p of ringPieces(r - w / 2, r + w / 2, true)) gold(p);
  // Edge ring from the mesh radius (vertices on it, chords inside) into the rim.
  for (const p of ringPieces(IN_R, clipRadius, false)) gold(p);

  // Spokes: a rectangle along each radial line from its start radius out past the clip circle.
  const spoke = (phi: number, startR: number) => {
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    const end = clipRadius + 1;
    const local: Pt[] = [
      [startR, -w / 2],
      [end, -w / 2],
      [end, w / 2],
      [startR, w / 2],
    ];
    const pts = clipConvex(
      local.map(([x, y]) => [x * c - y * s, x * s + y * c] as Pt),
      clipPoly,
    );
    if (pts.length) gold(pts);
  };
  for (let i = 0; i < INITIAL_SPOKES; i++) spoke((2 * Math.PI * i) / INITIAL_SPOKES, 0);
  let n = INITIAL_SPOKES;
  for (const d of lay.doublings) {
    // Every doubling step halves the angle; the new spokes sit at the odd multiples.
    for (let m = n * 2; m <= d.spokes; m *= 2) {
      for (let i = 1; i < m; i += 2) spoke((2 * Math.PI * i) / m, d.startR);
    }
    n = d.spokes;
  }

  const windowPolys: Pt[][] = [];
  for (const b of lay.bands) {
    if (b.rOut <= b.rIn || windowArc(b.rIn, b.spokes, w) <= 0) continue;
    for (let i = 0; i < b.spokes; i++) windowPolys.push(radialWindow((2 * Math.PI * i) / b.spokes, b.spokes, b.rIn, b.rOut, w));
  }

  // Bare mesh: a layer-1 opening over every window, its edges moved out by the
  // offset (arcs to radii rIn - d and rOut + d, sides to bar/2 - d from the
  // spoke lines, so corners stay sharp, as for the other meshes), capped at
  // the mesh radius so no layer 1 lies under the rim.
  if (opt.openingOffset !== undefined) {
    const d = opt.openingOffset;
    for (const b of lay.bands) {
      const ri = b.rIn - d;
      const ro = Math.min(b.rOut + d, IN_R);
      if (ro <= ri || windowArc(ri, b.spokes, w - 2 * d) <= 0) continue; // opening vanishes
      for (let i = 0; i < b.spokes; i++) {
        boundaries.push({ layer: 'holes', pts: radialWindow((2 * Math.PI * i) / b.spokes, b.spokes, b.rIn, b.rOut, w, d, IN_R) });
      }
    }
  }

  return {
    cells: [],
    boundaries,
    refs: [],
    arrays: [],
    windowPoly: [],
    windowCenters: [],
    windowArea: 0,
    windowPolys,
    openArea: windowPolys.reduce((a, p) => a + Math.abs(signedArea(p)), 0),
  };
}

/** "8 spokes, 16 from r = 400 µm, 32 from r = 850 µm" */
export function describeSpokes(lay: RadialLayout): string {
  return [`${INITIAL_SPOKES} spokes`, ...lay.doublings.map((d) => `${d.spokes} from r = ${+d.startR.toFixed(1)} µm`)].join(', ');
}
