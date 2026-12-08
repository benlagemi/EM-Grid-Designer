// Parallel bar grid (layer 2): straight bars along y, with open slots between
// them, inside the solid rim. Built from simple shapes, no booleans:
//
//   * The mesh area is divided into vertical columns: slot, bar, slot, bar ...
//     with one slot centred on the grid.  // REVIEW: centred slot or centred bar?
//   * A slot is KEPT (open) when its rectangle lies completely inside the mesh
//     radius and it is at least as long as it is wide.  // REVIEW
//     Its rectangle reaches as far up and down as the mesh radius allows.
//   * Bar columns and slots that are not kept are one solid strip; a kept slot
//     leaves a cap above and below it. Every shape is clipped (exact convex
//     clip) to a circle in the middle of the rim, which covers the rest.
//
// Columns share their x edges exactly (same numbers), so the pieces merge
// without gaps. A grid has only a few dozen of these shapes, so they are
// drawn flat inside the grid cell (the grid cell itself is placed per site).
import type { Pt } from '../types.ts';
import type { BarsMesh } from '../spec.ts';
import { circle, clipConvex } from './polygon.ts';
import type { MeshBuild, MeshOptions } from './mesh.ts';

const CLIP_VERTICES = 512;

export interface Slot {
  /** Slot centre x. */
  x: number;
  /** Half-length (the slot spans -halfLength..halfLength in y). */
  halfLength: number;
}

/** Kept slots of a bar grid, left to right. */
export function barSlots(mesh: BarsMesh, meshR: number): Slot[] {
  const pitch = mesh.bar + mesh.slot;
  const n = Math.ceil(meshR / pitch) + 1;
  const slots: Slot[] = [];
  for (let j = -n; j <= n; j++) {
    const x = j * pitch;
    const far = Math.abs(x) + mesh.slot / 2;
    if (far >= meshR) continue;
    const half = Math.sqrt(meshR * meshR - far * far);
    if (2 * half >= mesh.slot) slots.push({ x, halfLength: half });
  }
  return slots;
}

export function buildBars(mesh: BarsMesh, opt: MeshOptions): MeshBuild {
  const { meshRadius: IN_R, clipRadius } = opt;
  const pitch = mesh.bar + mesh.slot;
  const w = mesh.slot / 2;
  const clipPoly = circle(0, 0, clipRadius, CLIP_VERTICES);
  const top = clipRadius + 1;
  const slots = barSlots(mesh, IN_R);
  const kept = new Map(slots.map((s) => [Math.round(s.x / pitch), s]));

  const boundaries: MeshBuild['boundaries'] = [];
  const add = (x1: number, y1: number, x2: number, y2: number) => {
    const pts = clipConvex(
      [
        [x1, y1],
        [x2, y1],
        [x2, y2],
        [x1, y2],
      ],
      clipPoly,
    );
    if (pts.length) boundaries.push({ layer: 'mesh', pts });
  };

  // Column j: slot centred at j·pitch, followed by the bar up to the next slot.
  const n = Math.ceil(clipRadius / pitch) + 1;
  for (let j = -n; j <= n; j++) {
    const xs = j * pitch - w; // slot left edge
    const xb = j * pitch + w; // slot right edge = bar left edge
    const xn = (j + 1) * pitch - w; // next slot left edge = bar right edge
    if (xb < -clipRadius - pitch || xs > clipRadius + pitch) continue;
    const slot = kept.get(j);
    if (slot) {
      add(xs, slot.halfLength, xb, top);
      add(xs, -top, xb, -slot.halfLength);
    } else {
      add(xs, -top, xb, top);
    }
    add(xb, -top, xn, top);
  }

  if (opt.openingOffset !== undefined) {
    const d = opt.openingOffset;
    const limit = circle(0, 0, IN_R, CLIP_VERTICES);
    for (const s of slots) {
      const pts = clipConvex(
        [
          [s.x - w - d, -s.halfLength - d],
          [s.x + w + d, -s.halfLength - d],
          [s.x + w + d, s.halfLength + d],
          [s.x - w - d, s.halfLength + d],
        ],
        limit,
      );
      if (pts.length) boundaries.push({ layer: 'holes', pts });
    }
  }

  const windowPolys: Pt[][] = slots.map((s) => [
    [s.x - w, -s.halfLength],
    [s.x + w, -s.halfLength],
    [s.x + w, s.halfLength],
    [s.x - w, s.halfLength],
  ]);
  return {
    cells: [],
    boundaries,
    refs: [],
    arrays: [],
    windowPoly: [],
    windowCenters: [],
    windowArea: 0,
    windowPolys,
    openArea: slots.reduce((a, s) => a + mesh.slot * 2 * s.halfLength, 0),
  };
}
