// Slot grid and hole grid (layer 2): one centred opening in an otherwise solid
// disc. Built from simple shapes, no booleans, like the other meshes:
//
//   * Slot grid: the gold around the rectangle is four pieces (above, below,
//     left, right of it), each clipped (exact convex clip) to a circle in the
//     middle of the rim. Pieces share their edges exactly.
//   * Hole grid: the gold around the circle is a ring of pieces from the
//     opening polygon out to the clip circle, on shared angles.
//
// The opening must lie inside the mesh radius (validateSpec), so it never
// reaches the rim with the institution name and the design ID dots.
import type { Pt } from '../types.ts';
import type { HoleGridMesh, SlotGridMesh } from '../spec.ts';
import { circle, circleVertexCount, clipConvex, signedArea } from './polygon.ts';
import type { MeshBuild, MeshOptions } from './mesh.ts';

const CLIP_VERTICES = 512;
/** Max distance between the round opening's chords and its circle, µm. */
export const OPENING_SAG = 0.01;
/** Segments per gold piece around a round opening. */
const SEGMENTS_PER_PIECE = 8;

const rect = (x1: number, y1: number, x2: number, y2: number): Pt[] => [
  [x1, y1],
  [x2, y1],
  [x2, y2],
  [x1, y2],
];

/** Vertex count of a hole grid's round opening (multiple of SEGMENTS_PER_PIECE). */
export function openingVertexCount(r: number): number {
  const n = circleVertexCount(r, OPENING_SAG, 256, 4096);
  return Math.ceil(n / SEGMENTS_PER_PIECE) * SEGMENTS_PER_PIECE;
}

export function buildSlotGrid(mesh: SlotGridMesh, opt: MeshOptions): MeshBuild {
  const clipPoly = circle(0, 0, opt.clipRadius, CLIP_VERTICES);
  const big = opt.clipRadius + 1;
  const hx = mesh.length / 2;
  const hy = mesh.width / 2;
  const boundaries: MeshBuild['boundaries'] = [];
  const add = (pts: Pt[], layer: 'mesh' | 'holes' = 'mesh', limit = clipPoly) => {
    const c = clipConvex(pts, limit);
    if (c.length) boundaries.push({ layer, pts: c });
  };
  add(rect(-big, hy, big, big)); // above
  add(rect(-big, -big, big, -hy)); // below
  add(rect(-big, -hy, -hx, hy)); // left
  add(rect(hx, -hy, big, hy)); // right
  const window = rect(-hx, -hy, hx, hy);
  if (opt.openingOffset !== undefined) {
    const d = opt.openingOffset;
    add(rect(-hx - d, -hy - d, hx + d, hy + d), 'holes', circle(0, 0, opt.meshRadius, CLIP_VERTICES));
  }
  const area = mesh.length * mesh.width;
  return { cells: [], boundaries, refs: [], arrays: [], windowPoly: window, windowCenters: [], windowArea: area, windowPolys: [window], openArea: area };
}

export function buildHoleGrid(mesh: HoleGridMesh, opt: MeshOptions): MeshBuild {
  const r = mesh.diameter / 2;
  const n = openingVertexCount(opt.clipRadius);
  const window = circle(0, 0, r, n);
  // Outer edge on the clip circle, which lies inside the rim (the rim covers the rest).
  const outer = circle(0, 0, opt.clipRadius, n);
  const boundaries: MeshBuild['boundaries'] = [];
  for (let s = 0; s < n; s += SEGMENTS_PER_PIECE) {
    const idx = Array.from({ length: SEGMENTS_PER_PIECE + 1 }, (_, k) => (s + k) % n);
    const pts: Pt[] = [...idx.map((k) => outer[k]), ...[...idx].reverse().map((k) => window[k])];
    boundaries.push({ layer: 'mesh', pts: signedArea(pts) < 0 ? pts.reverse() : pts });
  }
  if (opt.openingOffset !== undefined) {
    // Grown or shrunk circle, never past the mesh radius.
    const ro = Math.min(r + opt.openingOffset, opt.meshRadius);
    boundaries.push({ layer: 'holes', pts: circle(0, 0, ro, openingVertexCount(ro)) });
  }
  const area = Math.abs(signedArea(window));
  return { cells: [], boundaries, refs: [], arrays: [], windowPoly: window, windowCenters: [], windowArea: area, windowPolys: [window], openArea: area };
}
