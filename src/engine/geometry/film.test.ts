import { describe, expect, it } from 'vitest';
import type { RoundHoleFilm } from '../spec.ts';
import { filmLattice, filmRows, holePolygon, holeXY, placeFilm } from './film.ts';
import { maxRadius } from './polygon.ts';

/** Ruby hole field: 2 x 1525 um. */
const FIELD = 3050;

const film = (lattice: 'triangular' | 'square', diameter = 2, spacing = 1): RoundHoleFilm => ({
  type: 'round',
  diameter,
  spacing,
  lattice,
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
    expect(lat).toEqual({ px: 3, py: 3, offsetOddRows: false });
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
