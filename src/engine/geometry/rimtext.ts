// Institution name in the top of each grid's rim (Ruby logo, e.g. "TECHNION"):
// drawn on layer 1 and cut out of the layer-2 rim. Text reads mirrored from
// the back of the grid, so it shows which side is up.
import type { Pt } from '../types.ts';
import { isDrawable, textAt } from '../text/text.ts';

export interface RimTextProfile {
  /** Capital-letter height including the stroke, µm (Ruby mask 2 logo_height). */
  height: number;
  strokeWidth: number;
  /** Minimum distance from the rim edges and from the design ID dots, µm. */
  clearance: number;
}

export interface RimText {
  /** Convex stroke shapes in grid coordinates (empty for an empty name). */
  polys: Pt[][];
  /** Ink box of the text. */
  box: [number, number, number, number] | null;
  /** Why the text cannot be used, or null. */
  issue: string | null;
}

function pointToConvexDistance(x: number, y: number, poly: readonly Pt[]): number {
  let inside = true;
  let best = Infinity;
  for (let k = 0; k < poly.length; k++) {
    const [ax, ay] = poly[k];
    const [bx, by] = poly[(k + 1) % poly.length];
    const cross = (bx - ax) * (y - ay) - (by - ay) * (x - ax);
    if (cross < 0) inside = false;
    const vx = bx - ax;
    const vy = by - ay;
    const l2 = vx * vx + vy * vy;
    const t = l2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - ax) * vx + (y - ay) * vy) / l2));
    best = Math.min(best, Math.hypot(x - ax - t * vx, y - ay - t * vy));
  }
  return inside ? 0 : best;
}

/**
 * Text centred at the top of the rim (centre of its capital box on the rim's
 * middle radius, like the Ruby logo), checked to stay `clearance` away from
 * both rim edges and from every ID dot.
 */
export function rimText(text: string, outerR: number, rimWidth: number, dots: readonly Pt[][], p: RimTextProfile): RimText {
  if (!text) return { polys: [], box: null, issue: null };
  if (!isDrawable(text)) return { polys: [], box: null, issue: 'the institution name can only use printable ASCII characters' };
  if (p.height + 2 * p.clearance > rimWidth) return { polys: [], box: null, issue: 'the rim is too narrow for the institution name' };
  const raw = textAt(text, p.height, p.strokeWidth, 0, 0);
  const rm = outerR - rimWidth / 2;
  const dx = -(raw.box[0] + raw.box[2]) / 2;
  const dy = rm - (raw.capBox[1] + raw.capBox[3]) / 2;
  const polys = raw.polys.map((poly) => poly.map(([x, y]) => [x + dx, y + dy] as Pt));
  const box: [number, number, number, number] = [raw.box[0] + dx, raw.box[1] + dy, raw.box[2] + dx, raw.box[3] + dy];

  const innerR = outerR - rimWidth;
  const rs = polys.flat().map(([x, y]) => Math.hypot(x, y));
  if (Math.min(...rs) < innerR + p.clearance || Math.max(...rs) > outerR - p.clearance) {
    return { polys, box, issue: 'the institution name is too long for the rim; shorten it' };
  }
  for (const dot of dots) {
    const cx = dot.reduce((a, q) => a + q[0], 0) / dot.length;
    const cy = dot.reduce((a, q) => a + q[1], 0) / dot.length;
    const r = Math.max(...dot.map(([x, y]) => Math.hypot(x - cx, y - cy)));
    if (polys.some((poly) => pointToConvexDistance(cx, cy, poly) < r + p.clearance)) {
      return { polys, box, issue: 'the institution name reaches the design ID dots; shorten it' };
    }
  }
  return { polys, box, issue: null };
}
