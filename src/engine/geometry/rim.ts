// Solid rim, drawn as a ring of simple arc pieces (no booleans). The orientation
// mark is a pair of notches in the outer edge of the rim; the pieces are cut at
// the notch edges, so the notch is simply a stretch with a smaller outer radius.
import type { Pt } from '../types.ts';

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
  const pieces: Pt[][] = [];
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
    pieces.push(piece);
    start = end;
  }
  return pieces;
}

function polar(r: number, a: number): Pt {
  return [r * Math.cos(a), r * Math.sin(a)];
}
