// Public API of the geometry engine (pure TypeScript, no DOM).
export * from './types.ts';
export * from './units.ts';
export * from './spec.ts';
export * from './profile.ts';
export * from './build.ts';
export * from './library.ts';
export * from './wafer.ts';
export { writeGds } from './gds/writer.ts';
export { describeSpokes, radialLayout } from './geometry/radial.ts';
export { clearCenterTest, filmLattice, filmRows, holeGap, holePolygon, holeReach, holeXY, lineSteps, slotPolygon } from './geometry/film.ts';
export type { ClearTest } from './geometry/film.ts';
export type { FilmLatticeInfo, FilmRow } from './geometry/film.ts';
export { signedArea } from './geometry/polygon.ts';
export { barSlots } from './geometry/bars.ts';
export * from './checks/checks.ts';
export * from './params.ts';
export * from './export/bundle.ts';
export { makeZip, crc32 } from './export/zip.ts';
