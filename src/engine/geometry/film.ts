// Layer 1: the perforated film (round, square or slot holes). One hole cell,
// placed line by line: every unbroken run of holes along a line is a single
// 1 x n array (as in the Ruby scripts' place_holes). Round and square holes
// run in rows (along x); slots run in columns (along y), as in Ruby mask 1.
import type { CellArray, CellRef, Pt } from '../types.ts';
import type { HoleFilm, Mesh } from '../spec.ts';
import { SQRT3, circle, circleVertexCount } from './polygon.ts';

/** Max distance between a hole's chords and its true circle, µm (16 vertices for 2 µm holes). */
const HOLE_SAG = 0.02;
/** Ruby mask 1 draws its slots with 32 vertices on the two round ends together. */
const SLOT_MIN_VERTICES = 32;

export interface FilmLatticeInfo {
  /** Hole spacing in x (along a row, or between columns). */
  px: number;
  /** Hole spacing in y (between rows, or along a column). */
  py: number;
  /** Direction of a line of holes: 'x' = rows (Ruby :rows), 'y' = columns (Ruby :cols). */
  axis: 'x' | 'y';
  /** Odd lines are shifted by half the spacing along the line. */
  offsetOdd: boolean;
}

export function filmLattice(film: HoleFilm): FilmLatticeInfo {
  if (film.type === 'elongated') {
    return { px: film.pitchX, py: film.pitchY, axis: 'y', offsetOdd: film.lattice === 'offset' };
  }
  const pitch = (film.type === 'round' ? film.diameter : film.side) + film.spacing;
  return film.lattice === 'triangular'
    ? { px: pitch, py: (pitch * SQRT3) / 2, axis: 'x', offsetOdd: true }
    : { px: pitch, py: pitch, axis: 'x', offsetOdd: false };
}

/** Spacing along a line and between lines. */
export function lineSteps(lat: FilmLatticeInfo): { along: number; across: number } {
  return lat.axis === 'x' ? { along: lat.px, across: lat.py } : { along: lat.py, across: lat.px };
}

/** Centre of hole b on line a (Ruby hole_xy, lattice :rows or :cols). */
export function holeXY(lat: FilmLatticeInfo, a: number, b: number): Pt {
  const odd = lat.offsetOdd && Math.abs(a) % 2 === 1;
  return lat.axis === 'x' ? [b * lat.px + (odd ? lat.px / 2 : 0), a * lat.py] : [a * lat.px, b * lat.py + (odd ? lat.py / 2 : 0)];
}

/** Vertical slot of width w and total length len with semicircular ends (Ruby slot(w, len, n)). */
export function slotPolygon(w: number, len: number): Pt[] {
  const r = w / 2;
  const c = len / 2 - w / 2;
  const n = Math.max(SLOT_MIN_VERTICES, circleVertexCount(r, HOLE_SAG));
  const half = n / 2;
  const pts: Pt[] = [];
  for (let k = 0; k <= half; k++) {
    const a = (Math.PI * k) / half;
    pts.push([r * Math.cos(a), c + r * Math.sin(a)]);
  }
  for (let k = 0; k <= half; k++) {
    const a = Math.PI + (Math.PI * k) / half;
    pts.push([r * Math.cos(a), -c + r * Math.sin(a)]);
  }
  return pts;
}

export function holePolygon(film: HoleFilm): Pt[] {
  if (film.type === 'square') {
    const h = film.side / 2;
    return [
      [-h, -h],
      [h, -h],
      [h, h],
      [-h, h],
    ];
  }
  if (film.type === 'elongated') return slotPolygon(film.width, film.length);
  const r = film.diameter / 2;
  return circle(0, 0, r, circleVertexCount(r, HOLE_SAG));
}

/**
 * Distance from a hole's centre to its farthest point used for the hole field
 * (half diagonal for squares; Ruby: max(w, len) / 2 for round holes and slots).
 */
export function holeReach(film: HoleFilm): number {
  if (film.type === 'square') return (film.side * Math.SQRT2) / 2;
  if (film.type === 'elongated') return Math.max(film.width, film.length) / 2;
  return film.diameter / 2;
}

/**
 * Smallest foil width between two holes (edge to edge), µm; <= 0 means holes
 * overlap. Round holes: the spacing (all six neighbours sit at one pitch).
 * Square holes on the triangular lattice: neighbouring rows (offset by half a
 * pitch, rows pitch·√3/2 apart) can come closer than the spacing. Slots: the
 * gaps between columns and along a column, and on the offset lattice the
 * distance to the shifted slots of the next column.
 */
export function holeGap(film: HoleFilm): number {
  if (film.type === 'round') return film.spacing;
  if (film.type === 'elongated') {
    const along = film.pitchY - film.length;
    const across = film.pitchX - film.width;
    if (film.lattice === 'rectangular') return Math.min(along, across);
    // Straight parts of two slots: x = 0 and x = pitchX, shifted by pitchY / 2.
    const c2 = film.length - film.width;
    const diag = Math.hypot(film.pitchX, Math.max(0, film.pitchY / 2 - c2)) - film.width;
    return Math.min(along, across, diag);
  }
  if (film.lattice === 'square') return film.spacing;
  const { px, py } = filmLattice(film);
  const dx = px / 2 - film.side;
  const dy = py - film.side;
  const rows = dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy);
  return Math.min(film.spacing, rows);
}

/** True where a hole centre falls in the hole-free middle of a mesh window. */
export type ClearTest = (x: number, y: number) => boolean;

/**
 * Hole-free window centres (Ruby mask 1 hole_allowed?), for square and
 * hexagonal meshes: a hole is left out when its centre lies in the middle of
 * its nearest window (hexagon `clearCenter` across flats, or a square of that
 * side) and that window is kept inside the mesh radius. Null when off.
 */
export function clearCenterTest(film: HoleFilm, mesh: Mesh, meshR: number): ClearTest | null {
  const h = film.clearCenter;
  // Same as supportsClearCenter() / meshWindow() in spec.ts (not imported: spec.ts imports this file).
  if (!(h > 0) || (mesh.type !== 'square' && mesh.type !== 'hex')) return null;
  const win = mesh.pitch - mesh.bar;
  if (mesh.type === 'square') {
    const p = mesh.pitch;
    const reach = (win / 2) * Math.SQRT2;
    return (x, y) => {
      const cx = Math.round(x / p) * p;
      const cy = Math.round(y / p) * p;
      return Math.abs(x - cx) <= h / 2 && Math.abs(y - cy) <= h / 2 && Math.hypot(cx, cy) + reach <= meshR;
    };
  }
  // Flat-topped hexagons, columns pw apart, odd columns shifted up by ph / 2.
  const ph = mesh.pitch;
  const pw = (ph * SQRT3) / 2;
  const r = win / SQRT3;
  return (x, y) => {
    const i1 = Math.floor(x / pw);
    const i2 = i1 + 1;
    const b1 = Math.abs(i1) % 2 === 1 ? ph / 2 : 0;
    const b2 = Math.abs(i2) % 2 === 1 ? ph / 2 : 0;
    const c1 = Math.round((y - b1) / ph) * ph + b1;
    const c2 = Math.round((y - b2) / ph) * ph + b2;
    const first = (x - i1 * pw) ** 2 + (y - c1) ** 2 < (x - i2 * pw) ** 2 + (y - c2) ** 2;
    const cx = first ? i1 * pw : i2 * pw;
    const cy = first ? c1 : c2;
    const dx = Math.abs(x - cx);
    const dy = Math.abs(y - cy);
    return Math.hypot(cx, cy) + r <= meshR && dy <= h / 2 && SQRT3 * dx + dy <= h;
  };
}

export interface FilmRow {
  /** Line index (a row, or a column for slots). */
  a: number;
  /** First and last hole index of this run (a line can hold several runs). */
  bFirst: number;
  bLast: number;
}

/**
 * Runs of holes, line by line, whose centre lies within fieldR - reach of the
 * grid centre, so every whole hole is inside the field (Ruby: search =
 * hole_field_r - max(w, len) / 2; half the diagonal for square holes). With a
 * hole-free centre, holes in it are left out and a line splits into runs.
 */
export function filmRows(film: HoleFilm, fieldDiameter: number, clear: ClearTest | null = null): FilmRow[] {
  const lat = filmLattice(film);
  const { along, across } = lineSteps(lat);
  const search = fieldDiameter / 2 - holeReach(film);
  const nA = Math.ceil(search / across);
  const nB = Math.ceil(search / along);
  const inside = (a: number, b: number) => {
    const [x, y] = holeXY(lat, a, b);
    return Math.hypot(x, y) <= search;
  };
  const rows: FilmRow[] = [];
  for (let a = -nA; a <= nA; a++) {
    const perp = a * across;
    if (Math.abs(perp) > search) continue;
    const p0 = holeXY(lat, a, 0);
    const off = lat.axis === 'x' ? p0[0] : p0[1];
    const X = Math.sqrt(search * search - perp * perp);
    let lo = Math.max(-nB, Math.ceil((-X - off) / along));
    let hi = Math.min(nB, Math.floor((X - off) / along));
    // Settle the boundary with the same test as the Ruby script.
    while (lo <= hi && !inside(a, lo)) lo++;
    while (lo - 1 >= -nB && inside(a, lo - 1)) lo--;
    while (hi >= lo && !inside(a, hi)) hi--;
    while (hi + 1 <= nB && inside(a, hi + 1)) hi++;
    if (lo > hi) continue;
    if (!clear) {
      rows.push({ a, bFirst: lo, bLast: hi });
      continue;
    }
    let start: number | null = null;
    for (let b = lo; b <= hi + 1; b++) {
      const ok = b <= hi && !clear(...holeXY(lat, a, b));
      if (ok && start === null) start = b;
      else if (!ok && start !== null) {
        rows.push({ a, bFirst: start, bLast: b - 1 });
        start = null;
      }
    }
  }
  return rows;
}

export interface FilmPlacement {
  refs: CellRef[];
  arrays: CellArray[];
  holeCount: number;
}

export function placeFilm(film: HoleFilm, fieldDiameter: number, holeCell: string, clear: ClearTest | null = null): FilmPlacement {
  const lat = filmLattice(film);
  const step: Pt = lat.axis === 'x' ? [lat.px, 0] : [0, lat.py];
  const perp: Pt = lat.axis === 'x' ? [0, lat.py] : [lat.px, 0];
  const refs: CellRef[] = [];
  const arrays: CellArray[] = [];
  let holeCount = 0;
  for (const row of filmRows(film, fieldDiameter, clear)) {
    const n = row.bLast - row.bFirst + 1;
    const origin = holeXY(lat, row.a, row.bFirst);
    if (n === 1) refs.push({ cell: holeCell, at: origin });
    else arrays.push({ cell: holeCell, origin, cols: n, rows: 1, colStep: step, rowStep: perp });
    holeCount += n;
  }
  return { refs, arrays, holeCount };
}
