// Everything the preview needs from one engine build, prepared once per build.
import type { BuildResult, DesignSpec, FilmLatticeInfo, FilmRow, Pt } from '../../engine/index.ts';
import { CELL, filmFieldDiameter, filmLattice, filmRows, flattenLayer, signedArea } from '../../engine/index.ts';
import type { ProcessProfile } from '../../engine/index.ts';

export interface FilmScene {
  lat: FilmLatticeInfo;
  /** Rows indexed by row number a (rowsByA[a - aMin]). */
  rowsByA: (FilmRow | undefined)[];
  aMin: number;
  holeR: number;
  /** Radius of the hole field. */
  fieldR: number;
}

export interface Scene {
  waferR: number;
  usableOutline: Pt[] | null;
  usableR: number;
  sites: Pt[];
  /** Gold disc radius. */
  gridR: number;
  meshR: number;
  /** Mesh shapes of one grid (grid-local), counter-clockwise, as exported. */
  meshPath: Path2D;
  meshShapeCount: number;
  film: FilmScene | null;
  /** Alignment marks (wafer coordinates): layer-1 features and layer-2 window pieces. */
  marks: { layer1: Path2D; layer2: Path2D; windows: [number, number, number, number][] };
}

export function buildScene(spec: DesignSpec, profile: ProcessProfile, result: BuildResult): Scene {
  const shapes = flattenLayer(result.library, CELL.grid, 'mesh');
  const meshPath = new Path2D();
  for (const pts of shapes) {
    // Same winding for every shape, so overlaps stay filled with the non-zero rule.
    const ring = signedArea(pts) < 0 ? [...pts].reverse() : pts;
    meshPath.moveTo(ring[0][0], ring[0][1]);
    for (let k = 1; k < ring.length; k++) meshPath.lineTo(ring[k][0], ring[k][1]);
    meshPath.closePath();
  }

  let film: FilmScene | null = null;
  if (spec.film.type === 'round') {
    const field = filmFieldDiameter(spec, profile);
    const rows = filmRows(spec.film, field);
    const aMin = rows.length ? rows[0].a : 0;
    const rowsByA: (FilmRow | undefined)[] = [];
    for (const r of rows) rowsByA[r.a - aMin] = r;
    film = { lat: filmLattice(spec.film), rowsByA, aMin, holeR: spec.film.diameter / 2, fieldR: field / 2 };
  }

  return {
    waferR: result.wafer.waferDiameter / 2,
    usableOutline: result.wafer.usableOutline,
    usableR: result.wafer.usableRadius,
    sites: result.wafer.sites.map((s) => [s.x, s.y] as const),
    gridR: result.grid.outerR,
    meshR: result.grid.meshR,
    meshPath,
    meshShapeCount: shapes.length,
    film,
    marks: markScene(result),
  };
}

function markScene(result: BuildResult): Scene['marks'] {
  const layer1 = new Path2D();
  const layer2 = new Path2D();
  const add = (path: Path2D, pts: readonly Pt[]) => {
    const ring = signedArea(pts) < 0 ? [...pts].reverse() : pts;
    path.moveTo(ring[0][0], ring[0][1]);
    for (let k = 1; k < ring.length; k++) path.lineTo(ring[k][0], ring[k][1]);
    path.closePath();
  };
  for (const c of result.library.cells) {
    if (!c.name.startsWith(CELL.alignPrefix)) continue;
    for (const b of c.boundaries) add(b.layer === 'holes' ? layer1 : layer2, b.pts);
  }
  return { layer1, layer2, windows: result.wafer.marks.map((m) => m.window) };
}
