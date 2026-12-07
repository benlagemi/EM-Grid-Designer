// Solid rim, drawn as a ring of simple arc pieces (no booleans). The orientation
// mark is a pair of notches in the outer edge of the rim; the pieces are cut at
// the notch edges, so the notch is simply a stretch with a smaller outer radius.
import type { Pt } from '../types.ts';
import { circle } from './polygon.ts';
import { decompose } from './slab.ts';
import type { Region } from './slab.ts';

/** Vertex count of the outer disc; the Ruby scripts use 256 (disc_vertices). */
export const DISC_VERTICES = 256;
/** Number of disc segments per rim piece (256 / 4 = 64 pieces). */
const SEGMENTS_PER_PIECE = 4;

export interface Notch {
  /** Centre angle, degrees, counter-clockwise from +x. */
  angleDeg: number;
  /** Width along the outer edge, µm. */
  width: number;
}

/**
 * Orientation mark: two notches of different widths at angles that are not
 * symmetric under any rotation or mirror, so the grid's top side is
 * recognisable. // REVIEW: sizes, angles and depth are a first proposal.
 */
export const ORIENTATION_MARK = {
  notches: [
    { angleDeg: 90, width: 300 },
    { angleDeg: 210, width: 150 },
  ] as Notch[],
  /** Notch depth as a fraction of the rim width, from the outer edge. */
  depthFraction: 0.5,
};

export interface RimOptions {
  outerR: number;
  /** Inner edge of the rim (= mesh radius IN_R). */
  innerR: number;
  notches: Notch[];
  notchDepth: number;
}

/**
 * Rim pieces. Outer vertices sit on the same 256 angles as the Ruby disc. The
 * inner edge is a polygon whose chords stay OUTSIDE innerR, so the rim never
 * reaches into a window that touches the mesh radius.
 */
export function rimPieces(opt: RimOptions): Pt[][] {
  return rimPieceList(opt).map((p) => p.pts);
}

interface RimPiece {
  pts: Pt[];
  a0: number;
  a1: number;
  notched: boolean;
}

function rimPieceList(opt: RimOptions): RimPiece[] {
  const { outerR, innerR, notches, notchDepth } = opt;
  const n = DISC_VERTICES;
  const TWO_PI = 2 * Math.PI;
  const innerVertexR = innerR / Math.cos(Math.PI / n);

  const intervals = notches.map((nt) => {
    const c = (((nt.angleDeg % 360) + 360) % 360) * (Math.PI / 180);
    const half = nt.width / 2 / outerR;
    if (c - half < 0 || c + half > TWO_PI) throw new Error('orientation notch must not cross 0°');
    return [c - half, c + half] as const;
  });

  const breaks: number[] = [];
  for (let m = 0; m <= n; m++) breaks.push((TWO_PI * m) / n);
  for (const [a, b] of intervals) breaks.push(a, b);
  breaks.sort((x, y) => x - y);
  const uniq = breaks.filter((v, k) => k === 0 || v - breaks[k - 1] > 1e-12);

  const inNotch = (a: number) => intervals.some(([lo, hi]) => a > lo && a < hi);
  const pieces: RimPiece[] = [];
  let start = 0;
  while (start < uniq.length - 1) {
    const notched = inNotch((uniq[start] + uniq[start + 1]) / 2);
    let end = start + 1;
    while (
      end < uniq.length - 1 &&
      end - start < SEGMENTS_PER_PIECE &&
      inNotch((uniq[end] + uniq[end + 1]) / 2) === notched
    ) {
      end++;
    }
    const rOut = notched ? outerR - notchDepth : outerR;
    const piece: Pt[] = [];
    for (let k = start; k <= end; k++) piece.push(polar(rOut, uniq[k]));
    for (let k = end; k >= start; k--) piece.push(polar(innerVertexR, uniq[k]));
    pieces.push({ pts: piece, a0: uniq[start], a1: uniq[end], notched });
    start = end;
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

/** Centres-and-polygons of the design ID dots, centred in the rim (Ruby design_id_dots). */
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
 * Rim pieces with the ID dots cut out (layer 2). Pieces that a dot touches are
 * rebuilt as (outer disc ∩ wedge) - (inner polygon ∪ dots) with the strip
 * method; all others are the plain arc pieces.
 */
export function rimShapes(opt: RimOptions, dots: Pt[][]): Pt[][] {
  const pieces = rimPieceList(opt);
  if (!dots.length) return pieces.map((p) => p.pts);
  const n = DISC_VERTICES;
  const outer = circle(0, 0, opt.outerR, n);
  const inner = circle(0, 0, opt.innerR / Math.cos(Math.PI / n), n);
  const ranges = dots.map((d) => {
    const angs = d.map(([x, y]) => (Math.atan2(y, x) + 2 * Math.PI) % (2 * Math.PI));
    const c = angs.reduce((a, b) => a + b, 0) / angs.length;
    const half = Math.max(...angs.map((a) => Math.abs(a - c)));
    return [c - half, c + half] as const;
  });
  const out: Pt[][] = [];
  for (const p of pieces) {
    const hit = dots.filter((_, k) => ranges[k][1] > p.a0 && ranges[k][0] < p.a1);
    if (!hit.length) {
      out.push(p.pts);
      continue;
    }
    if (p.notched) throw new Error('design ID dot overlaps an orientation notch');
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
