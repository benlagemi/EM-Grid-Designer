// Solid rim, drawn as a ring of simple arc pieces (no booleans). Features cut
// through the rim (design ID dots, the institution text) are handled by
// rebuilding only the pieces they touch with the strip method.
import type { Pt } from '../types.ts';
import { circle } from './polygon.ts';
import { decompose } from './slab.ts';
import type { Region } from './slab.ts';

/** Vertex count of the outer disc; the Ruby scripts use 256 (disc_vertices). */
export const DISC_VERTICES = 256;
/** Number of disc segments per rim piece (256 / 4 = 64 pieces). */
const SEGMENTS_PER_PIECE = 4;

export interface RimOptions {
  outerR: number;
  /** Inner edge of the rim (= mesh radius IN_R). */
  innerR: number;
}

interface RimPiece {
  pts: Pt[];
  a0: number;
  a1: number;
}

/**
 * Rim pieces. Outer vertices sit on the same 256 angles as the Ruby disc. The
 * inner edge is a polygon whose chords stay OUTSIDE innerR, so the rim never
 * reaches into a window that touches the mesh radius.
 */
export function rimPieces(opt: RimOptions): Pt[][] {
  return rimPieceList(opt).map((p) => p.pts);
}

function rimPieceList(opt: RimOptions): RimPiece[] {
  const { outerR, innerR } = opt;
  const n = DISC_VERTICES;
  const innerVertexR = innerR / Math.cos(Math.PI / n);
  const pieces: RimPiece[] = [];
  for (let start = 0; start < n; start += SEGMENTS_PER_PIECE) {
    const end = Math.min(n, start + SEGMENTS_PER_PIECE);
    const angles: number[] = [];
    for (let m = start; m <= end; m++) angles.push((2 * Math.PI * m) / n);
    const piece: Pt[] = [...angles.map((a) => polar(outerR, a)), ...[...angles].reverse().map((a) => polar(innerVertexR, a))];
    pieces.push({ pts: piece, a0: angles[0], a1: angles[angles.length - 1] });
  }
  return pieces;
}

function polar(r: number, a: number): Pt {
  return [r * Math.cos(a), r * Math.sin(a)];
}

export interface IdDots {
  /** Number of dots in each group (0 = none). */
  count: number;
  dotDiameter: number;
  dotGap: number;
  anglesDeg: number[];
  vertices: number;
}

/** Polygons of the design ID dots, centred in the rim (Ruby design_id_dots). */
export function idDotPolygons(outerR: number, rimWidth: number, d: IdDots): Pt[][] {
  if (d.count <= 0) return [];
  const rm = outerR - rimWidth / 2;
  const r = d.dotDiameter / 2;
  const step = (d.dotDiameter + d.dotGap) / rm;
  const out: Pt[][] = [];
  for (const deg of d.anglesDeg) {
    const a0 = (deg * Math.PI) / 180;
    for (let k = 0; k < d.count; k++) {
      const a = a0 + (k - (d.count - 1) / 2) * step;
      out.push(circle(rm * Math.cos(a), rm * Math.sin(a), r, d.vertices));
    }
  }
  return out;
}

/**
 * Rim pieces with convex cut-outs removed (layer 2): design ID dots and the
 * strokes of the institution text. Pieces that a cut-out touches are rebuilt
 * as (outer disc ∩ wedge) - (inner polygon ∪ cut-outs) with the strip method;
 * all others are the plain arc pieces. Cut-outs must not cross angle 0.
 */
export function rimShapes(opt: RimOptions, cutouts: Pt[][]): Pt[][] {
  const pieces = rimPieceList(opt);
  if (!cutouts.length) return pieces.map((p) => p.pts);
  const n = DISC_VERTICES;
  const outer = circle(0, 0, opt.outerR, n);
  const inner = circle(0, 0, opt.innerR / Math.cos(Math.PI / n), n);
  const ranges = cutouts.map((d) => {
    const angs = d.map(([x, y]) => (Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI));
    return [Math.min(...angs), Math.max(...angs)] as const;
  });
  const out: Pt[][] = [];
  for (const p of pieces) {
    const hit = cutouts.filter((_, k) => ranges[k][1] > p.a0 && ranges[k][0] < p.a1);
    if (!hit.length) {
      out.push(p.pts);
      continue;
    }
    const R2 = opt.outerR * 2;
    const wedge: Pt[] = [[0, 0]];
    const steps = 8;
    for (let k = 0; k <= steps; k++) {
      const a = p.a0 + ((p.a1 - p.a0) * k) / steps;
      wedge.push([R2 * Math.cos(a), R2 * Math.sin(a)]);
    }
    const region: Region = {
      diff: [{ inter: [{ poly: outer }, { poly: wedge }] }, { union: [{ poly: inner }, ...hit.map((d) => ({ poly: d }))] }],
    };
    out.push(...decompose(region));
  }
  return out;
}
