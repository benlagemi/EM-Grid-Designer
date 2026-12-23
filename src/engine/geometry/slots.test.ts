// Elongated film holes, hole-free window centres, slot and hole grids, and the
// foil-span check.
import { describe, expect, it } from 'vitest';
import { buildDesign, CELL } from '../build.ts';
import { defaultSpec, loadSpec, validateSpec, type DesignSpec, type FilmSpec, type Mesh, type ElongatedFilm } from '../spec.ts';
import { flattenLayer } from '../library.ts';
import type { ProcessProfile } from '../profile.ts';
import profileJson from '../../config/process-profile.json';
import { runChecks } from '../checks/checks.ts';
import { methodsText } from '../export/bundle.ts';
import { clearCenterTest, filmLattice, filmRows, holeGap, holePolygon, holeXY, placeFilm, slotPolygon } from './film.ts';
import { pointInPolygon, signedArea } from './polygon.ts';
import maskD2 from '../../../reference/validate/specs/mask1-D2.json';
import maskD3 from '../../../reference/validate/specs/mask1-D3.json';
import { FILM_TYPES as FILM_CATALOG, GRID_TYPES as GRID_CATALOG } from '../../content/catalog.ts';
import { CANDIDATES } from '../../content/recommendations.ts';

const profile = profileJson as unknown as ProcessProfile;
const FIELD = 3050;

const slots = (o: Partial<ElongatedFilm> = {}): ElongatedFilm => ({
  type: 'elongated',
  width: 2,
  length: 6,
  pitchX: 5,
  pitchY: 9,
  lattice: 'offset',
  clearCenter: 0,
  ...o,
});

function spec(mesh: Mesh, film: FilmSpec): DesignSpec {
  const s = defaultSpec();
  s.designs[0].grid.mesh = mesh;
  s.designs[0].film = film;
  return s;
}

describe('elongated film holes (Ruby mask 1 slot cells)', () => {
  it('slot polygon = Ruby slot(w, len, 32): vertical, round ends, 34 points', () => {
    const p = slotPolygon(2, 6);
    expect(p).toHaveLength(34);
    const xs = p.map((q) => q[0]);
    const ys = p.map((q) => q[1]);
    expect(Math.min(...xs)).toBeCloseTo(-1, 12);
    expect(Math.max(...xs)).toBeCloseTo(1, 12);
    expect(Math.min(...ys)).toBeCloseTo(-3, 12);
    expect(Math.max(...ys)).toBeCloseTo(3, 12);
    // Ruby: top end from angle 0 to π around (0, c), c = len/2 - w/2 = 2
    expect(p[0][0]).toBeCloseTo(1, 12);
    expect(p[0][1]).toBeCloseTo(2, 12);
    expect(p[16][0]).toBeCloseTo(-1, 12);
    expect(p[17][1]).toBeCloseTo(-2, 12);
    expect(holePolygon(slots())).toEqual(p);
  });

  it('offset columns = Ruby lattice :cols: odd columns shifted by py / 2', () => {
    const lat = filmLattice(slots());
    expect(lat).toEqual({ px: 5, py: 9, axis: 'y', offsetOdd: true });
    expect(holeXY(lat, 0, 1)).toEqual([0, 9]);
    expect(holeXY(lat, 1, 0)).toEqual([5, 4.5]);
    expect(holeXY(lat, -1, 0)).toEqual([-5, 4.5]);
    expect(filmLattice(slots({ lattice: 'rectangular' })).offsetOdd).toBe(false);
  });

  it('runs go along columns (one array per column) and every slot lies inside the field', () => {
    const f = slots({ width: 2, length: 8, pitchX: 5, pitchY: 11 });
    const pl = placeFilm(f, FIELD, 'HOLE');
    for (const a of pl.arrays) {
      expect(a.colStep).toEqual([0, 11]);
      expect(a.rows).toBe(1);
    }
    const rows = filmRows(f, FIELD);
    expect(new Set(rows.map((r) => r.a)).size).toBe(rows.length); // one run per column without a clear centre
    const lat = filmLattice(f);
    for (const r of rows) {
      for (const b of [r.bFirst, r.bLast]) {
        const [x, y] = holeXY(lat, r.a, b);
        expect(Math.hypot(x, y)).toBeLessThanOrEqual(FIELD / 2 - 4 + 1e-9);
      }
    }
    expect(pl.holeCount).toBe(rows.reduce((n, r) => n + r.bLast - r.bFirst + 1, 0));
  });

  it('foil gap: columns, along a column, and to the shifted column', () => {
    expect(holeGap(slots())).toBe(3); // 5 - 2 (shifted slots overlap in y: straight parts 5 µm apart)
    expect(holeGap(slots({ pitchY: 7 }))).toBe(1); // 7 - 6
    // short slots far apart in y: the diagonal can be the smallest gap
    const f = slots({ width: 2, length: 3, pitchX: 2.5, pitchY: 20 });
    expect(holeGap(f)).toBeCloseTo(0.5, 12);
    const g = slots({ width: 4, length: 5, pitchX: 4.2, pitchY: 6 });
    // straight parts 1 µm long, shifted by 3: diag = hypot(4.2, 3 - 1) - 4
    expect(holeGap(g)).toBeCloseTo(Math.min(1, 0.2, Math.hypot(4.2, 2) - 4), 12);
    expect(holeGap(slots({ lattice: 'rectangular', pitchX: 4, pitchY: 7.5 }))).toBe(1.5);
  });

  it('validation refuses overlapping or round elongated holes', () => {
    const m: Mesh = { type: 'square', pitch: 125, bar: 40 };
    expect(validateSpec(spec(m, slots()), profile)).toEqual([]);
    expect(validateSpec(spec(m, slots({ length: 2 })), profile).map((i) => i.path)).toContain('designs.0.film.length');
    expect(validateSpec(spec(m, slots({ pitchX: 2 })), profile).map((i) => i.path)).toContain('designs.0.film.pitchX');
    expect(validateSpec(spec(m, slots({ pitchY: 6 })), profile).map((i) => i.path)).toContain('designs.0.film.pitchY');
  });

  it('builds one slot cell, placed by column arrays; checks test the hole width and gap', () => {
    const s = spec({ type: 'square', pitch: 125, bar: 40 }, slots());
    const r = buildDesign(s, profile, { gridOnly: true });
    const hole = r.library.cells.find((c) => c.name === CELL.hole)!;
    expect(hole.boundaries[0].pts).toHaveLength(34);
    const film = r.library.cells.find((c) => c.name === CELL.film)!;
    expect(film.arrays.length).toBeGreaterThan(500);
    expect(r.stats.holesPerGrid).toBeGreaterThan(150_000);
    const c = runChecks(s, profile, buildDesign(s, profile));
    expect(c.find((x) => x.id === 'd0.hole')!.label).toBe('Film hole width');
    expect(c.find((x) => x.id === 'd0.holegap')!.detail).toContain('3 µm');
  }, 60_000);
});

describe('hole-free window centres (Ruby clear_center)', () => {
  // Ruby mask 1 design 2: hex mesh pitch_h 60, bar 9; slots 2 x 6 at 5 x 9; clear 35.
  const hex: Mesh = { type: 'hex', pitch: 60, bar: 9 };
  const meshR = 3009 / 2 - 260;
  const f = slots({ clearCenter: 35 });

  it('leaves out every slot centred in the clear hexagon of a kept window, and only those', () => {
    const test = clearCenterTest(f, hex, meshR)!;
    expect(test(0, 0)).toBe(true); // window (0, 0) centre
    expect(test(0, 17.4)).toBe(true); // just inside the top flat (35 / 2)
    expect(test(0, 17.6)).toBe(false);
    expect(test(35 / Math.sqrt(3) - 0.1, 0)).toBe(true); // just inside the corner
    expect(test(35 / Math.sqrt(3) + 0.1, 0)).toBe(false);
    expect(test(60 * Math.sqrt(3) / 2, 30)).toBe(true); // centre of the odd column's window
    // a window cut by the mesh edge is solid: nothing to clear there
    const far = Math.round(meshR / 60) * 60;
    expect(test(0, far)).toBe(false);
  });

  it('splits columns into runs around the clear centres', () => {
    const plain = filmRows(slots(), FIELD);
    const rows = filmRows(f, FIELD, clearCenterTest(f, hex, meshR));
    expect(rows.length).toBeGreaterThan(plain.length * 5);
    const lat = filmLattice(f);
    const test = clearCenterTest(f, hex, meshR)!;
    for (const r of rows.slice(0, 2000)) for (let b = r.bFirst; b <= r.bLast; b++) expect(test(...holeXY(lat, r.a, b))).toBe(false);
  });

  it('square windows clear a square of that side', () => {
    const sq: Mesh = { type: 'square', pitch: 125, bar: 40 };
    const test = clearCenterTest({ ...f, clearCenter: 50 }, sq, 1289.5)!;
    expect(test(24.9, 24.9)).toBe(true);
    expect(test(25.1, 0)).toBe(false);
    expect(test(125 + 10, -10)).toBe(true);
  });

  it('is off without a regular mesh and must be smaller than the window', () => {
    expect(clearCenterTest(f, { type: 'radial', bar: 40, ringSpacing: 150, hubRadius: 100 }, meshR)).toBeNull();
    expect(validateSpec(spec(hex, f), profile)).toEqual([]);
    expect(validateSpec(spec(hex, { ...f, clearCenter: 51 }), profile).map((i) => i.path)).toEqual(['designs.0.film.clearCenter']);
  });

  it('the build places fewer elongated holes, and the methods text names the centre', () => {
    const s = spec(hex, f);
    s.designs[0].grid.rimWidth = 260;
    const with_ = buildDesign(s, profile, { gridOnly: true });
    const without = buildDesign(spec(hex, slots()), profile, { gridOnly: true });
    expect(with_.stats.holesPerGrid).toBeLessThan(0.8 * without.stats.holesPerGrid);
    const txt = methodsText(s, profile, buildDesign(s, profile));
    expect(txt).toContain('elongated (capsule-shaped) holes (hole width 2 µm, hole length');
    expect(txt).toContain('hole-free window centre (hexagon across flats) 35 µm');
  }, 60_000);
});

describe('slot grid and hole grid', () => {
  it.each([
    ['slot grid L2X1', { type: 'slot', length: 2000, width: 1000 } as Mesh, 2000 * 1000],
    ['slot grid 2 x 0.6 mm', { type: 'slot', length: 2000, width: 600 } as Mesh, 2000 * 600],
    ['hole grid 1500 µm', { type: 'hole', diameter: 1500 } as Mesh, Math.PI * 750 * 750],
  ])('%s: gold = disc minus the opening, one opening, connected to the rim', (_n, mesh, area) => {
    const s = spec(mesh, { type: 'bare', openingOffset: 0 });
    s.institution = '';
    const r = buildDesign(s, profile, { gridOnly: true });
    expect(r.stats.windowsPerGrid).toBe(1);
    expect(r.grid.windowArea / area).toBeCloseTo(1, 4);
    const gold = flattenLayer(r.library, CELL.grid, 'mesh');
    const inGold = (x: number, y: number) => gold.some((p) => pointInPolygon(x, y, p));
    const inOpening = (x: number, y: number) =>
      mesh.type === 'slot' ? Math.abs(x) < mesh.length / 2 && Math.abs(y) < mesh.width / 2 : mesh.type === 'hole' && Math.hypot(x, y) < mesh.diameter / 2;
    let seed = 7;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    for (let k = 0; k < 3000; k++) {
      const x = (rnd() * 2 - 1) * 1500;
      const y = (rnd() * 2 - 1) * 1500;
      if (Math.hypot(x, y) > 1504) continue;
      const inside = inOpening(x, y);
      // skip points within 0.05 µm of the opening edge (polygon chords)
      if ([[0.05, 0], [-0.05, 0], [0, 0.05], [0, -0.05]].some(([dx, dy]) => inOpening(x + dx, y + dy) !== inside)) continue;
      expect(inGold(x, y), `(${x}, ${y})`).toBe(!inside);
    }
    for (const p of gold) expect(signedArea(p)).toBeGreaterThan(0);
    const c = runChecks(s, profile, buildDesign(s, profile));
    expect(c.find((x) => x.id === 'd0.islands')!.status).toBe('pass');
    expect(c.find((x) => x.id === 'd0.bar')).toBeUndefined();
    expect(c.find((x) => x.id === 'd0.foilspan')).toBeUndefined(); // bare: no foil
  }, 60_000);

  it('the institution name sits in the rim, clear of the largest catalog openings', () => {
    for (const mesh of [{ type: 'slot', length: 2000, width: 1000 }, { type: 'hole', diameter: 2000 }] as Mesh[]) {
      const s = spec(mesh, { type: 'bare', openingOffset: 0 });
      const r = buildDesign(s, profile, { gridOnly: true });
      const meshR = r.grid.meshR;
      for (const p of r.grid.rimText) for (const [x, y] of p) expect(Math.hypot(x, y)).toBeGreaterThan(meshR);
      for (const w of r.grid.windowPolys) for (const [x, y] of w) expect(Math.hypot(x, y)).toBeLessThanOrEqual(meshR);
    }
  });

  it('methods text describes the single opening', () => {
    const s = spec({ type: 'slot', length: 2000, width: 1000 }, { type: 'bare', openingOffset: 0 });
    const txt = methodsText(s, profile, buildDesign(s, profile));
    expect(txt).toContain('slot grid (one rectangular opening) (opening length (horizontal) 2000 µm, opening width 1000 µm); 1 opening gives');
    expect(txt).toContain('The film is removed in the opening');
    expect(txt).toContain('(opening offset 0 µm)');
    expect(txt).not.toMatch(/bars|mesh window|window opening/);
  }, 60_000);
});

describe('foil span check (warning, not failure)', () => {
  const span = (mesh: Mesh, film: FilmSpec) => {
    const s = spec(mesh, film);
    return runChecks(s, profile, buildDesign(s, profile)).find((x) => x.id === 'd0.foilspan');
  };

  it('warns as untested when foil spans a slot grid opening', () => {
    const c = span({ type: 'slot', length: 2000, width: 1000 }, { type: 'continuous' })!;
    expect(c.status).toBe('warn');
    expect(c.detail).toBe('Foil spans up to 1000 µm, larger than tested in this process (limit 200 µm).');
  }, 60_000);

  it('applies to every grid type: 75 mesh warns, 100 mesh and R100 are at the limit and pass', () => {
    const round = { type: 'round', diameter: 2, spacing: 1, lattice: 'triangular', clearCenter: 0 } as FilmSpec;
    expect(span({ type: 'square', pitch: 333, bar: 50 }, round)!.status).toBe('warn');
    expect(span({ type: 'square', pitch: 250, bar: 50 }, round)!.status).toBe('pass');
    expect(span({ type: 'bars', bar: 50, slot: 200 }, round)!.status).toBe('pass');
    expect(span({ type: 'hole', diameter: 600 }, slots())!.status).toBe('warn');
  }, 120_000);
});

describe('the "slots" film was renamed "elongated" (elongated holes)', () => {
  it('old spec files with film type "slots" still load and validate', () => {
    for (const raw of [maskD2, maskD3]) {
      expect(raw.film.type).toBe('slots'); // the reference specs (version 1) keep the old name
      const s = loadSpec(JSON.parse(JSON.stringify(raw)));
      expect(s.designs[0].film.type).toBe('elongated');
      expect(validateSpec(s, profile)).toEqual([]);
    }
    const old = { ...defaultSpec(), designs: [{ ...defaultSpec().designs[0], film: { ...slots(), type: 'slots' } }] };
    expect(loadSpec(JSON.parse(JSON.stringify(old))).designs[0].film).toEqual(slots());
  });

  it('the catalog card says elongated, capsule-shaped holes and names no mask or design numbers', () => {
    const card = FILM_CATALOG.find((c) => c.id === 'elongated')!;
    expect(card.name).toBe('Elongated holes');
    expect(card.info.join(' ')).toMatch(/capsule-shaped/);
    expect(card.info.join(' ')).toMatch(/rounded ends/);
    expect(card.info.join(' ')).toMatch(/2 × 6 µm holes at a 5 × 9 µm pitch, matches our reference masks/);
    const texts: string[] = [...FILM_CATALOG, ...GRID_CATALOG].flatMap((c) => [c.name, c.summary, ...c.info]);
    texts.push(...CANDIDATES.flatMap((c) => [c.name, c.summary, ...c.rules.flatMap((r) => [r.reason ?? '', r.source])]));
    for (const t of texts) expect(t).not.toMatch(/mask 1|design [23]\b|\bD[23]\b/i);
  });
});
