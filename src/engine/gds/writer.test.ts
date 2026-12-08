import { describe, expect, it } from 'vitest';
import { writeGds } from './writer.ts';
import { readGds } from './reader.ts';
import { REC } from './records.ts';
import type { Library } from '../types.ts';
import { buildDesign, CELL } from '../build.ts';
import { defaultSpec } from '../spec.ts';
import type { ProcessProfile } from '../profile.ts';
import profileJson from '../../config/process-profile.json';

const profile = profileJson as unknown as ProcessProfile;
const date = new Date(Date.UTC(2026, 0, 2, 3, 4, 5));

const small: Library = {
  name: 'TESTLIB',
  top: 'TOP',
  cells: [
    { name: 'SQ', boundaries: [{ layer: 'holes', pts: [[0, 0], [1, 0], [1, 1], [0, 1]] }], refs: [], arrays: [] },
    {
      name: 'TOP',
      boundaries: [{ layer: 'mesh', pts: [[-0.0004, 0], [10.0005, 0], [5, -7.2]] }],
      refs: [{ cell: 'SQ', at: [100, -50.5] }],
      arrays: [{ cell: 'SQ', origin: [2.5, 3], cols: 4, rows: 2, colStep: [3, 0], rowStep: [0.5, 2.598] }],
    },
  ],
};

describe('GDS writer', () => {
  it('writes the record sequence of a library', () => {
    const f = readGds(writeGds(small, { date }));
    const t = f.recordTypes;
    expect(t.slice(0, 4)).toEqual([REC.HEADER, REC.BGNLIB, REC.LIBNAME, REC.UNITS]);
    expect(t[t.length - 1]).toBe(REC.ENDLIB);
    expect(t.filter((x) => x === REC.BGNSTR)).toHaveLength(2);
    expect(t.filter((x) => x === REC.ENDSTR)).toHaveLength(2);
    expect(f.version).toBe(600);
    expect(f.libName).toBe('TESTLIB');
  });

  it('uses µm user units and a 1 nm database unit', () => {
    const f = readGds(writeGds(small, { date }));
    expect(f.userUnit).toBe(0.001);
    expect(f.dbuMeters).toBe(1e-9);
  });

  it('writes closed boundaries in nm on the right layer, rounding half away from zero', () => {
    const f = readGds(writeGds(small, { date }));
    const sq = f.structures.find((s) => s.name === 'SQ')!;
    expect(sq.boundaries).toEqual([{ layer: 1, datatype: 0, xy: [0, 0, 1000, 0, 1000, 1000, 0, 1000, 0, 0] }]);
    const top = f.structures.find((s) => s.name === 'TOP')!;
    expect(top.boundaries[0].layer).toBe(2);
    // -0.0004 µm -> 0 nm, 10.0005 µm -> 10001 nm, -7.2 µm -> -7200 nm
    expect(top.boundaries[0].xy).toEqual([0, 0, 10001, 0, 5000, -7200, 0, 0]);
  });

  it('writes SREF and AREF with the GDS three-point lattice', () => {
    const f = readGds(writeGds(small, { date }));
    const top = f.structures.find((s) => s.name === 'TOP')!;
    expect(top.srefs).toEqual([{ sname: 'SQ', xy: [100000, -50500] }]);
    expect(top.arefs).toEqual([
      // origin, origin + cols * colStep, origin + rows * rowStep
      { sname: 'SQ', cols: 4, rows: 2, xy: [2500, 3000, 2500 + 4 * 3000, 3000, 2500 + 2 * 500, 3000 + 2 * 2598] },
    ]);
  });

  it('pads odd-length strings', () => {
    const bytes = writeGds({ ...small, name: 'ODD' }, { date });
    expect(readGds(bytes).libName).toBe('ODD');
    expect(bytes.length % 2).toBe(0);
  });

  it('is deterministic for a fixed date', () => {
    expect(writeGds(small, { date })).toEqual(writeGds(small, { date }));
  });

  it('rejects references to missing cells', () => {
    const bad: Library = { ...small, cells: [small.cells[1]] };
    expect(() => writeGds(bad)).toThrow(/missing cell SQ/);
  });

  it('drops polygons that collapse at 1 nm', () => {
    const lib: Library = {
      name: 'L',
      top: 'T',
      cells: [{ name: 'T', boundaries: [{ layer: 'mesh', pts: [[0, 0], [0.0001, 0], [0.0001, 0.0001]] }], refs: [], arrays: [] }],
    };
    expect(readGds(writeGds(lib)).structures[0].boundaries).toHaveLength(0);
  });
});

describe('GDS of a full design keeps the hierarchy', () => {
  const result = buildDesign(defaultSpec(), profile);
  const f = readGds(writeGds(result.library, { date }));
  const byName = new Map(f.structures.map((s) => [s.name, s]));

  it('defines one hole and places the film as row arrays', () => {
    expect(byName.get(CELL.hole)!.boundaries).toHaveLength(1);
    const film = byName.get(CELL.film)!;
    expect(film.boundaries).toHaveLength(0);
    const holes = film.arefs.reduce((n, a) => n + a.cols * a.rows, 0) + film.srefs.length;
    expect(holes).toBe(result.stats.holesPerGrid);
    expect(holes).toBeGreaterThan(500_000);
  });

  it('places one grid cell per wafer site', () => {
    const wafer = byName.get(CELL.wafer)!;
    expect(wafer.srefs.filter((r) => r.sname === CELL.grid)).toHaveLength(result.wafer.sites.length);
    const marks = wafer.srefs.filter((r) => r.sname.startsWith(CELL.alignPrefix));
    expect(marks).toHaveLength(result.wafer.marks.length);
    const field = wafer.srefs.filter((r) => r.sname.startsWith('FIELD') || r.sname === 'FRAME' || r.sname === 'LABEL');
    expect(field.length).toBeGreaterThan(0);
    expect(marks.length + result.wafer.sites.length + field.length).toBe(wafer.srefs.length);
    expect(wafer.boundaries).toHaveLength(0);
  });

  it('stays small although the wafer has hundreds of millions of holes', () => {
    expect(result.stats.holesOnWafer).toBeGreaterThan(1e8);
    expect(writeGds(result.library).length).toBeLessThan(1_000_000);
  });
});
