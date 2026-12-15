import { describe, expect, it } from 'vitest';
import type { RoundHoleFilm, SquareHoleFilm } from '../spec.ts';
import { filmLattice, filmRows, holeGap, holePolygon, holeXY, placeFilm } from './film.ts';
import { maxRadius } from './polygon.ts';

/** Ruby hole field: 2 x 1525 um. */
const FIELD = 3050;

const film = (lattice: 'triangular' | 'square', diameter = 2, spacing = 1): RoundHoleFilm => ({
  type: 'round',
  diameter,
  spacing,
  lattice,
  clearCenter: 0,
});

describe('film holes', () => {
  it('uses a triangular lattice like the Ruby scripts (rows offset by half a pitch)', () => {
    const lat = filmLattice(film('triangular', 2, 2)); // Ruby FOIL: 2 µm holes, 4 µm pitch
    expect(lat.px).toBe(4);
    expect(lat.py).toBeCloseTo((4 * Math.sqrt(3)) / 2, 12);
    expect(holeXY(lat, 1, 0)).toEqual([2, lat.py]);
    expect(holeXY(lat, -1, 0)).toEqual([2, -lat.py]);
    expect(holeXY(lat, 2, 3)).toEqual([12, 2 * lat.py]);
  });

  it('offers a square lattice', () => {
    const lat = filmLattice(film('square'));
    expect(lat).toEqual({ px: 3, py: 3, axis: 'x', offsetOdd: false });
  });

  it('uses 16 vertices for 2 µm holes, as the Ruby scripts do', () => {
    expect(holePolygon(film('triangular'))).toHaveLength(16);
  });

  it.each(['triangular', 'square'] as const)('%s: every whole hole lies inside the field, and all such holes are placed', (lattice) => {
    const f = film(lattice);
    const lat = filmLattice(f);
    const search = FIELD / 2 - f.diameter / 2;
    const rows = filmRows(f, FIELD);
    let placed = 0;
    for (const row of rows) {
      for (const b of [row.bFirst, row.bLast]) {
        const [x, y] = holeXY(lat, row.a, b);
        expect(Math.hypot(x, y)).toBeLessThanOrEqual(search);
      }
      // the next hole out on each side is outside
      for (const b of [row.bFirst - 1, row.bLast + 1]) {
        const [x, y] = holeXY(lat, row.a, b);
        expect(Math.hypot(x, y)).toBeGreaterThan(search);
      }
      placed += row.bLast - row.bFirst + 1;
    }
    // Independent brute-force count over the lattice.
    let brute = 0;
    const n = Math.ceil(search / Math.min(lat.px, lat.py)) + 1;
    for (let a = -n; a <= n; a++) {
      for (let b = -n; b <= n; b++) {
        const [x, y] = holeXY(lat, a, b);
        if (Math.hypot(x, y) <= search) brute++;
      }
    }
    expect(placed).toBe(brute);
    expect(placeFilm(f, FIELD, 'HOLE').holeCount).toBe(placed);
    // hole polygon + furthest centre stays inside the field
    expect(search + maxRadius(holePolygon(f))).toBeLessThanOrEqual(FIELD / 2 + 1e-9);
  });

  it('places each row as one array', () => {
    const f = film('triangular');
    const p = placeFilm(f, FIELD, 'HOLE');
    expect(p.arrays.length + p.refs.length).toBe(filmRows(f, FIELD).length);
    for (const a of p.arrays) expect(a.rows).toBe(1);
  });
});

describe('square film holes', () => {
  const sq = (lattice: 'triangular' | 'square', side = 2, spacing = 2): SquareHoleFilm => ({ type: 'square', side, spacing, lattice, clearCenter: 0 });

  it('hole cell is one axis-aligned square of the given side', () => {
    expect(holePolygon(sq('square', 2))).toEqual([
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]);
  });

  it('pitch = side + spacing on both lattices', () => {
    expect(filmLattice(sq('square'))).toEqual({ px: 4, py: 4, axis: 'x', offsetOdd: false });
    const t = filmLattice(sq('triangular'));
    expect(t.px).toBe(4);
    expect(t.py).toBeCloseTo(2 * Math.sqrt(3), 12);
  });

  it('smallest foil gap: the spacing on the square lattice, less between offset rows on the triangular one', () => {
    expect(holeGap(sq('square', 2, 2))).toBe(2);
    // 2 µm squares, 4 µm pitch: rows 3.464 µm apart, offset 2 µm -> corners 1.464 µm apart vertically
    expect(holeGap(sq('triangular', 2, 2))).toBeCloseTo(2 * Math.sqrt(3) - 2, 12);
    // offset rows clear in x and y: diagonal corner distance
    const f = sq('triangular', 2, 6); // pitch 8: dx = 2, dy = 4.928
    expect(holeGap(f)).toBeCloseTo(Math.min(6, Math.hypot(2, 4 * Math.sqrt(3) - 2)), 12);
    // round holes: all neighbours at one pitch
    expect(holeGap(film('triangular', 2, 1))).toBe(1);
    // overlapping rows
    expect(holeGap(sq('triangular', 2, 0.2))).toBeLessThan(0);
  });

  it.each(['triangular', 'square'] as const)('%s: every whole square lies inside the field; one array per row', (lattice) => {
    const f = sq(lattice);
    const lat = filmLattice(f);
    const search = FIELD / 2 - Math.SQRT2;
    const rows = filmRows(f, FIELD);
    let placed = 0;
    for (const row of rows) {
      for (const b of [row.bFirst, row.bLast]) {
        const [x, y] = holeXY(lat, row.a, b);
        for (const [dx, dy] of holePolygon(f)) expect(Math.hypot(x + dx, y + dy)).toBeLessThanOrEqual(FIELD / 2 + 1e-9);
      }
      for (const b of [row.bFirst - 1, row.bLast + 1]) {
        const [x, y] = holeXY(lat, row.a, b);
        expect(Math.hypot(x, y)).toBeGreaterThan(search);
      }
      placed += row.bLast - row.bFirst + 1;
    }
    const p = placeFilm(f, FIELD, 'HOLE');
    expect(p.holeCount).toBe(placed);
    expect(p.arrays.length + p.refs.length).toBe(rows.length);
    // about the field area / cell area
    const cellArea = lat.px * lat.py;
    expect(placed / ((Math.PI * search * search) / cellArea)).toBeCloseTo(1, 2);
  });
});
