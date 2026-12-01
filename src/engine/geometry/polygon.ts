import type { Pt } from '../types.ts';

export const SQRT3 = Math.sqrt(3);

/**
 * Regular n-gon with its vertices ON the circle of radius r, vertex k at angle
 * 2πk/n (+ phase). KLayout's DPolygon.ellipse puts its n vertices at the same
 * angles, so with the same n our discs and holes have the same vertices as the
 * Ruby scripts'. // REVIEW: confirm with the reference/validate XOR.
 */
export function circle(cx: number, cy: number, r: number, n: number, phase = 0): Pt[] {
  const pts: Pt[] = [];
  for (let k = 0; k < n; k++) {
    const a = phase + (2 * Math.PI * k) / n;
    pts.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]);
  }
  return pts;
}

/**
 * Smallest vertex count (multiple of 4, at least minN) whose chords stay within
 * `sag` of a circle of radius r.
 */
export function circleVertexCount(r: number, sag: number, minN = 16, maxN = 1024): number {
  let n = minN;
  while (n < maxN && r * (1 - Math.cos(Math.PI / n)) > sag) n += 4;
  return n;
}

/** Signed area (positive = counter-clockwise). */
export function signedArea(pts: readonly Pt[]): number {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    a += pts[j][0] * pts[i][1] - pts[i][0] * pts[j][1];
  }
  return a / 2;
}

export function translate(pts: readonly Pt[], dx: number, dy: number): Pt[] {
  return pts.map(([x, y]) => [x + dx, y + dy] as const);
}

export function scale(pts: readonly Pt[], s: number): Pt[] {
  return pts.map(([x, y]) => [x * s, y * s] as const);
}

/** Even-odd point-in-polygon test. */
export function pointInPolygon(x: number, y: number, pts: readonly Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function maxRadius(pts: readonly Pt[]): number {
  let m = 0;
  for (const [x, y] of pts) m = Math.max(m, Math.hypot(x, y));
  return m;
}

/**
 * Intersection of a polygon with a CONVEX counter-clockwise clip polygon
 * (Sutherland–Hodgman). Exact for convex subjects, which is all we use it for.
 * Returns [] when nothing is left.
 */
export function clipConvex(subject: readonly Pt[], clip: readonly Pt[]): Pt[] {
  let out: Pt[] = subject.slice();
  for (let i = 0; i < clip.length && out.length > 0; i++) {
    const [ax, ay] = clip[i];
    const [bx, by] = clip[(i + 1) % clip.length];
    const side = (p: Pt) => (bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax);
    const input = out;
    out = [];
    for (let k = 0; k < input.length; k++) {
      const p = input[k];
      const q = input[(k + 1) % input.length];
      const sp = side(p);
      const sq = side(q);
      if (sp >= 0) out.push(p);
      if ((sp >= 0) !== (sq >= 0)) {
        const t = sp / (sp - sq);
        out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
      }
    }
  }
  return out.length >= 3 && Math.abs(signedArea(out)) > 1e-12 ? out : [];
}
