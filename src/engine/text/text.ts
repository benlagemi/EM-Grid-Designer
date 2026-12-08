// Text as geometry, with the Hershey Simplex stroke font. Each stroke segment
// becomes a convex "capsule" (rectangle with rounded ends), so text can be
// drawn on layer 1 (overlapping shapes) or cut out of layer 2 (as convex
// obstacles for the strip decomposition).
import type { Pt } from '../types.ts';
import { HERSHEY_SIMPLEX } from './hershey-simplex.ts';

/** Height of a capital letter in font units (Hershey: from 'F' = -12 to '[' = 9). */
const CAP_UNITS = 21;
/** Vertices on each rounded capsule end (half circle). */
const CAP_STEPS = 4;

interface Glyph {
  left: number;
  right: number;
  /** Polylines in font units, y up, baseline at 0. */
  strokes: Pt[][];
}

const glyphCache = new Map<number, Glyph>();

function glyph(code: number): Glyph {
  const cached = glyphCache.get(code);
  if (cached) return cached;
  const data = HERSHEY_SIMPLEX[code - 32];
  if (data === undefined) throw new Error(`no glyph for character code ${code}`);
  const v = (c: string) => c.charCodeAt(0) - 82;
  const strokes: Pt[][] = [];
  let cur: Pt[] = [];
  for (let k = 2; k < data.length; k += 2) {
    const pair = data.slice(k, k + 2);
    if (pair === ' R') {
      if (cur.length) strokes.push(cur);
      cur = [];
      continue;
    }
    // y down in the font, baseline at +9: flip and move the baseline to 0
    cur.push([v(pair[0]), 9 - v(pair[1])]);
  }
  if (cur.length) strokes.push(cur);
  const g = { left: v(data[0]), right: v(data[1]), strokes };
  glyphCache.set(code, g);
  return g;
}

/** Characters the font can draw (printable ASCII). */
export function isDrawable(text: string): boolean {
  return /^[\x20-\x7e]*$/.test(text);
}

export interface TextLayout {
  /** Polylines in µm, origin at the left end of the baseline, before placement. */
  strokes: Pt[][];
  /** Advance width (µm) and ink bounding box (µm, strokes only, no stroke width). */
  width: number;
  bbox: [number, number, number, number];
}

/** Lay out one line of text with the given capital height (µm). */
export function layoutText(text: string, capHeight: number): TextLayout {
  if (!isDrawable(text)) throw new Error('text must be printable ASCII');
  const s = capHeight / CAP_UNITS;
  const strokes: Pt[][] = [];
  let x = 0;
  for (const ch of text) {
    const g = glyph(ch.charCodeAt(0));
    for (const st of g.strokes) strokes.push(st.map(([gx, gy]) => [x + (gx - g.left) * s, gy * s] as Pt));
    x += (g.right - g.left) * s;
  }
  const pts = strokes.flat();
  const bbox: [number, number, number, number] = pts.length
    ? [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))]
    : [0, 0, 0, 0];
  return { strokes, width: x, bbox };
}

/** Convex capsule around segment a-b with the given total width. */
export function capsule(a: Pt, b: Pt, width: number): Pt[] {
  const r = width / 2;
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const len = Math.hypot(dx, dy);
  const th = len > 1e-12 ? Math.atan2(dy, dx) : 0;
  const pts: Pt[] = [];
  // end cap around b from -90° to +90°, then around a from +90° to +270°
  for (let k = 0; k <= CAP_STEPS; k++) {
    const t = th - Math.PI / 2 + (Math.PI * k) / CAP_STEPS;
    pts.push([b[0] + r * Math.cos(t), b[1] + r * Math.sin(t)]);
  }
  for (let k = 0; k <= CAP_STEPS; k++) {
    const t = th + Math.PI / 2 + (Math.PI * k) / CAP_STEPS;
    pts.push([a[0] + r * Math.cos(t), a[1] + r * Math.sin(t)]);
  }
  return pts;
}

/** Convex shapes of laid-out text, translated by (x, y). */
export function textPolygons(layout: TextLayout, strokeWidth: number, x: number, y: number): Pt[][] {
  const out: Pt[][] = [];
  for (const st of layout.strokes) {
    if (st.length === 1) out.push(capsule([st[0][0] + x, st[0][1] + y], [st[0][0] + x, st[0][1] + y], strokeWidth));
    for (let k = 0; k + 1 < st.length; k++) {
      out.push(capsule([st[k][0] + x, st[k][1] + y], [st[k + 1][0] + x, st[k + 1][1] + y], strokeWidth));
    }
  }
  return out;
}

export interface PlacedText {
  polys: Pt[][];
  /** Ink box including the stroke width (descenders included). */
  box: [number, number, number, number];
  /** Capital box: baseline to cap height, including the stroke width. */
  capBox: [number, number, number, number];
}

/**
 * Text whose capital letters are capHeight tall INCLUDING the stroke width
 * (like filled glyphs of that height), placed with its left ink edge at x and
 * the bottom of its capital box (baseline minus half a stroke) at y. This matches the Ruby label_region
 * (bbox.left = x, bbox.bottom = y) for KLayout's font, which has no
 * descenders; Hershey descenders (g, y, p ...) hang below y.
 */
export function textAt(text: string, capHeight: number, strokeWidth: number, x: number, y: number): PlacedText {
  if (strokeWidth >= capHeight) throw new Error('stroke width must be smaller than the letter height');
  const L = layoutText(text, capHeight - strokeWidth);
  const r = strokeWidth / 2;
  const dx = x - (L.bbox[0] - r);
  const dy = y + r; // baseline
  return {
    polys: textPolygons(L, strokeWidth, dx, dy),
    box: [L.bbox[0] - r + dx, L.bbox[1] - r + dy, L.bbox[2] + r + dx, L.bbox[3] + r + dy],
    capBox: [L.bbox[0] - r + dx, dy - r, L.bbox[2] + r + dx, dy - r + capHeight],
  };
}
