// Alignment marks between layer 1 (holes) and layer 2 (mesh), as in the Ruby
// mask scripts (mark_rects, place_mark, align_mark). All numbers come from the
// process profile's alignmentMarks block.
//
// Inside a mark window layer 2 is solid ("teal") and layer 1 is empty, so:
//   layer-1 features ("red")   are drawn on layer 1,
//   layer-2 features ("white") are left out of the solid layer-2 window.
// A feature is mirrored in x when the site says so (sx = -1).
import type { Pt } from './types.ts';
import type { AlignmentMarkProfile, MarkSite } from './profile.ts';
import type { Rect } from './geometry/decompose.ts';
import { rectilinearDifference, rectMinusConvex, rectPoly } from './geometry/decompose.ts';
import { circle } from './geometry/polygon.ts';
import { DISC_VERTICES } from './geometry/rim.ts';

export interface MarkRects {
  /** Drawn on layer 1. */
  red: Rect[];
  /** Left out of the layer-2 window. */
  white: Rect[];
  /** Openings inside white shapes (box-in-box frame), i.e. stay layer 2. */
  cut: Rect[];
}

const box = (x1: number, y1: number, x2: number, y2: number): Rect => [
  Math.min(x1, x2),
  Math.min(y1, y2),
  Math.max(x1, x2),
  Math.max(y1, y2),
];

/** One mark in its own coordinates (Ruby mark_rects). */
export function markRects(p: AlignmentMarkProfile): MarkRects {
  const red: Rect[] = [];
  const white: Rect[] = [];
  const cut: Rect[] = [];
  const c = p.coarse;
  // Large brush: three horizontal fingers, layer-1 half right of x = 0, layer-2 half left.
  for (const k of [-1, 0, 1]) {
    const y0 = c.bigY + k * (c.bigW + c.bigGap) - c.bigW / 2;
    white.push(box(-c.bigLen, y0, 0, y0 + c.bigW));
    red.push(box(0, y0, c.bigLen, y0 + c.bigW));
  }
  // Small brush: three vertical fingers, layer-1 half above y = smallY, layer-2 half below.
  for (const k of [-1, 0, 1]) {
    const x0 = k * (c.smallW + c.smallGap) - c.smallW / 2;
    red.push(box(x0, c.smallY, x0 + c.smallW, c.smallY + c.smallLen));
    white.push(box(x0, c.smallY - c.smallLen, x0 + c.smallW, c.smallY));
  }
  // Plus on layer 1, with layer-2 caps at the arm ends.
  const h = c.plusLen / 2;
  const w = c.plusW / 2;
  const q = c.plusW;
  red.push(box(-h, -w, h, w), box(-w, -h, w, h));
  white.push(box(h, -w, h + q, w), box(-h - q, -w, -h, w), box(-w, h, w, h + q), box(-w, -h - q, w, -h));

  const f = p.fine;
  if (f.enabled) {
    const bw = f.barW / 2;
    const [bx, by] = f.boxAt;
    const s0 = f.box / 2;
    const s1 = s0 + f.boxGap;
    const s2 = s1 + f.frameW;
    red.push(box(bx - s0, by - s0, bx + s0, by + s0));
    white.push(box(bx - s2, by - s2, bx + s2, by + s2));
    cut.push(box(bx - s1, by - s1, bx + s1, by + s1));
    const [vx, vy] = f.vxAt;
    const [hx, hy] = f.vyAt;
    for (let k = -f.vernN; k <= f.vernN; k++) {
      const len = k === 0 ? f.zeroLen : f.barLen;
      const xw = vx + k * f.pitchWafer;
      const xm = vx + k * f.pitchMask;
      red.push(box(xw - bw, vy, xw + bw, vy + len));
      white.push(box(xm - bw, vy - len, xm + bw, vy));
      const yw = hy + k * f.pitchWafer;
      const ym = hy + k * f.pitchMask;
      red.push(box(hx, yw - bw, hx + len, yw + bw));
      white.push(box(hx - len, ym - bw, hx, ym + bw));
    }
  }
  return { red, white, cut };
}

/** Rectangles placed at (cx, cy), mirrored in x when sx = -1 (Ruby place_rects). */
export function placeRects(list: Rect[], cx: number, cy: number, sx: number): Rect[] {
  return list.map(([x1, y1, x2, y2]) => box(cx + sx * x1, cy + y1, cx + sx * x2, cy + y2));
}

/** Centre of the mark's features (window centre relative to the mark origin, unmirrored). */
export function markMid(p: AlignmentMarkProfile): Pt {
  const { red, white } = markRects(p);
  const all = [...red, ...white];
  return [
    (Math.min(...all.map((b) => b[0])) + Math.max(...all.map((b) => b[2]))) / 2,
    (Math.min(...all.map((b) => b[1])) + Math.max(...all.map((b) => b[3]))) / 2,
  ];
}

function pointBoxDist(px: number, py: number, [x1, y1, x2, y2]: Rect): number {
  return Math.hypot(Math.max(x1 - px, 0, px - x2), Math.max(y1 - py, 0, py - y2));
}

export interface PlacedMark {
  site: MarkSite;
  /** Mark origin (centre of the plus). */
  origin: Pt;
  sx: 1 | -1;
  /** Full window square (before cutting around grids). */
  window: Rect;
}

function windowAt(p: AlignmentMarkProfile, site: MarkSite, ox: number, oy: number): PlacedMark {
  const sx = site.mirror ? -1 : 1;
  const [mx, my] = markMid(p);
  const wx = ox + sx * mx;
  const wy = oy + my;
  const hw = p.window / 2;
  return { site, origin: [ox, oy], sx, window: [wx - hw, wy - hw, wx + hw, wy + hw] };
}

/**
 * Ruby place_mark: start far outside on the site's ray from (0, yCenter) and
 * move in (coarse, then fine steps) while every feature stays at least
 * gridR + featureGap from every grid centre.
 */
export function placeMarkWalkIn(p: AlignmentMarkProfile, site: MarkSite, grids: readonly Pt[], gridR: number): PlacedMark {
  const need = gridR + p.featureGap;
  const a = (site.angleDeg * Math.PI) / 180;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const oy = p.yCenter;
  const sx = site.mirror ? -1 : 1;
  const { red, white } = markRects(p);
  const features = [...red, ...white];
  const reach = (p.window / 2) * Math.SQRT2 + need;
  const clear = (cx: number, cy: number) => {
    const near = grids.filter(([x, y]) => Math.hypot(x - cx, y - cy) < reach);
    return placeRects(features, cx, cy, sx).every((b) => near.every(([x, y]) => pointBoxDist(x, y, b) >= need));
  };
  let t = p.searchFrom;
  for (const step of p.searchSteps) {
    while (t > step && clear(ux * (t - step), oy + uy * (t - step))) t -= step;
  }
  return windowAt(p, site, ux * t, oy + uy * t);
}

/**
 * Mark on the site's ray from (0, yCenter), as far out as possible with the
 * whole window square inside the usable circle.
 */
export function placeMarkInside(p: AlignmentMarkProfile, site: MarkSite, usableR: number): PlacedMark {
  const a = (site.angleDeg * Math.PI) / 180;
  const ux = Math.cos(a);
  const uy = Math.sin(a);
  const fits = (t: number) => {
    const m = windowAt(p, site, ux * t, p.yCenter + uy * t);
    const [x1, y1, x2, y2] = m.window;
    return Math.max(Math.hypot(x1, y1), Math.hypot(x1, y2), Math.hypot(x2, y1), Math.hypot(x2, y2)) <= usableR;
  };
  let lo = 0;
  let hi = usableR;
  if (!fits(lo)) throw new Error(`alignment window does not fit on the wafer (${site.name})`);
  for (let k = 0; k < 60; k++) {
    const mid = (lo + hi) / 2;
    if (fits(mid)) lo = mid;
    else hi = mid;
  }
  // Snap the ray position to 1 µm (inwards) so mark coordinates stay tidy.
  const t = Math.floor(lo);
  return windowAt(p, site, ux * t, p.yCenter + uy * t);
}

/** Keep-out around a grid: its footprint disc (256-gon) grown by gridGap, like Ruby's sized(). */
export function keepOutPolygon(x: number, y: number, gridR: number, gridGap: number): Pt[] {
  // Growing a regular n-gon by d moves every edge out by d: the vertex radius
  // grows by d / cos(pi/n) (KLayout's sized() on a polygon with small corners).
  return circle(x, y, gridR + gridGap / Math.cos(Math.PI / DISC_VERTICES), DISC_VERTICES);
}

/** Does the grid's footprint + gap touch the window square? */
export function gridTouchesWindow(x: number, y: number, gridR: number, gridGap: number, window: Rect): boolean {
  return pointBoxDist(x, y, window) < gridR + gridGap;
}

export interface MarkGeometry {
  layer1: Pt[][];
  layer2: Pt[][];
}

/**
 * Shapes of one placed mark: layer 1 = the red features; layer 2 = window
 * minus white features (plus the box-in-box opening) minus the keep-out
 * around nearby grids (Ruby: window region - keep_out - white_marks).
 */
export function markGeometry(p: AlignmentMarkProfile, m: PlacedMark, grids: readonly Pt[], gridR: number): MarkGeometry {
  const { red, white, cut } = markRects(p);
  const [ox, oy] = m.origin;
  const reds = placeRects(red, ox, oy, m.sx);
  const whites = placeRects(white, ox, oy, m.sx);
  const cuts = placeRects(cut, ox, oy, m.sx);
  // Window minus (white minus cut) = window minus white, plus (cut inside white).
  const solid = rectilinearDifference([m.window], whites);
  const refill = rectilinearDifference(cuts, []);
  const keepOut = grids
    .filter(([x, y]) => pointBoxDist(x, y, m.window) < gridR + p.gridGap + 1)
    .map(([x, y]) => keepOutPolygon(x, y, gridR, p.gridGap));
  const layer2: Pt[][] = [];
  for (const r of [...solid, ...refill]) layer2.push(...rectMinusConvex(r, keepOut));
  return { layer1: reds.map(rectPoly), layer2 };
}
