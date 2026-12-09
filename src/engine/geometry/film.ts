// Layer 1: the perforated film (round or square holes). One hole cell, placed
// row by row: every row of holes is a single 1 x n array (as in the Ruby
// scripts' place_holes).
import type { CellArray, CellRef, Pt } from '../types.ts';
import type { HoleFilm } from '../spec.ts';
import { SQRT3, circle, circleVertexCount } from './polygon.ts';

/** Max distance between a hole's chords and its true circle, µm (16 vertices for 2 µm holes). */
const HOLE_SAG = 0.02;

export interface FilmLatticeInfo {
  /** Hole spacing along a row. */
  px: number;
  /** Row spacing. */
  py: number;
  /** Odd rows are shifted by px/2 (triangular lattice). */
  offsetOddRows: boolean;
}

const size = (f: HoleFilm) => (f.type === 'round' ? f.diameter : f.side);

export function filmLattice(film: HoleFilm): FilmLatticeInfo {
  const pitch = size(film) + film.spacing;
  return film.lattice === 'triangular'
    ? { px: pitch, py: (pitch * SQRT3) / 2, offsetOddRows: true }
    : { px: pitch, py: pitch, offsetOddRows: false };
}

/** Centre of hole b in row a (Ruby hole_xy for lattice :rows). */
export function holeXY(lat: FilmLatticeInfo, a: number, b: number): Pt {
  return [b * lat.px + (lat.offsetOddRows && Math.abs(a) % 2 === 1 ? lat.px / 2 : 0), a * lat.py];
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
  const r = film.diameter / 2;
  return circle(0, 0, r, circleVertexCount(r, HOLE_SAG));
}

/** Distance from a hole's centre to its farthest point (half diagonal for squares). */
export function holeReach(film: HoleFilm): number {
  return film.type === 'square' ? (film.side * Math.SQRT2) / 2 : film.diameter / 2;
}

/**
 * Smallest foil width between two holes (edge to edge), µm; <= 0 means holes
 * overlap. Along a row it is the spacing. On the triangular lattice, square
 * holes in neighbouring rows (offset by half a pitch, rows pitch·√3/2 apart)
 * can come closer than that; round holes cannot (all six neighbours sit at
 * one pitch).
 */
export function holeGap(film: HoleFilm): number {
  if (film.type === 'round' || film.lattice === 'square') return film.spacing;
  const { px, py } = filmLattice(film);
  const dx = px / 2 - film.side;
  const dy = py - film.side;
  const rows = dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy);
  return Math.min(film.spacing, rows);
}

export interface FilmRow {
  /** Row index. */
  a: number;
  /** First and last hole index in the row. */
  bFirst: number;
  bLast: number;
}

/**
 * Rows of holes whose centre lies within fieldR - reach of the grid centre, so
 * every whole hole is inside the field (Ruby: search = hole_field_r - w/2 for
 * round holes; half the diagonal for square holes).
 */
export function filmRows(film: HoleFilm, fieldDiameter: number): FilmRow[] {
  const lat = filmLattice(film);
  const search = fieldDiameter / 2 - holeReach(film);
  const nA = Math.ceil(search / lat.py);
  const nB = Math.ceil(search / lat.px);
  const inside = (a: number, b: number) => {
    const [x, y] = holeXY(lat, a, b);
    return Math.hypot(x, y) <= search;
  };
  const rows: FilmRow[] = [];
  for (let a = -nA; a <= nA; a++) {
    const y = a * lat.py;
    if (Math.abs(y) > search) continue;
    const off = holeXY(lat, a, 0)[0];
    const X = Math.sqrt(search * search - y * y);
    let lo = Math.max(-nB, Math.ceil((-X - off) / lat.px));
    let hi = Math.min(nB, Math.floor((X - off) / lat.px));
    // Settle the boundary with the same test as the Ruby script.
    while (lo <= hi && !inside(a, lo)) lo++;
    while (lo - 1 >= -nB && inside(a, lo - 1)) lo--;
    while (hi >= lo && !inside(a, hi)) hi--;
    while (hi + 1 <= nB && inside(a, hi + 1)) hi++;
    if (lo <= hi) rows.push({ a, bFirst: lo, bLast: hi });
  }
  return rows;
}

export interface FilmPlacement {
  refs: CellRef[];
  arrays: CellArray[];
  holeCount: number;
}

export function placeFilm(film: HoleFilm, fieldDiameter: number, holeCell: string): FilmPlacement {
  const lat = filmLattice(film);
  const refs: CellRef[] = [];
  const arrays: CellArray[] = [];
  let holeCount = 0;
  for (const row of filmRows(film, fieldDiameter)) {
    const n = row.bLast - row.bFirst + 1;
    const origin = holeXY(lat, row.a, row.bFirst);
    if (n === 1) refs.push({ cell: holeCell, at: origin });
    else arrays.push({ cell: holeCell, origin, cols: n, rows: 1, colStep: [lat.px, 0], rowStep: [0, lat.py] });
    holeCount += n;
  }
  return { refs, arrays, holeCount };
}
