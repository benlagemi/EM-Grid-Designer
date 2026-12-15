// Everything the preview needs from one engine build, prepared once per build.
import type { BuildResult, DesignSpec, FilmLatticeInfo, FilmRow, Pt } from '../../engine/index.ts';
import { CELL, clearCenterTest, filmFieldDiameter, filmLattice, filmRows, flattenLayer, holeReach, isHoleFilm, signedArea } from '../../engine/index.ts';
import type { ProcessProfile } from '../../engine/index.ts';

export interface FilmScene {
  lat: FilmLatticeInfo;
  /** Runs of holes per line, indexed by line number a (runsByA[a - aMin]). */
  runsByA: (FilmRow[] | undefined)[];
  aMin: number;
  /** Hole shape around its centre. */
  shape: { kind: 'round'; r: number } | { kind: 'square'; h: number } | { kind: 'slot'; w: number; len: number };
  /** Distance from a hole centre to its farthest point. */
  reach: number;
  /** Radius of the hole field. */
  fieldR: number;
}

export interface DesignScene {
  /** Mesh shapes of one grid (grid-local), counter-clockwise, as exported. */
  meshPath: Path2D;
  /** Layer-1 shapes of the grid cell (ID dots, bare-mesh openings), grid-local. */
  idDots: Path2D;
  film: FilmScene | null;
  meshR: number;
}

export interface Scene {
  waferR: number;
  usableOutline: Pt[] | null;
  usableR: number;
  sites: Pt[];
  /** Design index of each site. */
  siteDesign: number[];
  /** Gold disc radius (shared by all designs). */
  gridR: number;
  /** Largest hole-field radius of all designs. */
  fieldR: number;
  designs: DesignScene[];
  /** Sector lines (from the centre, at the start angles) when the wafer has several designs. */
  sectors: { centre: Pt; starts: number[] } | null;
  /** Alignment marks (wafer coordinates): layer-1 features and layer-2 window pieces. */
  marks: { layer1: Path2D; layer2: Path2D; windows: [number, number, number, number][] };
  /** Wafer field (layer 1, removed) and frame (layer 2) around the grids. */
  field: { layer1: Path2D; layer2: Path2D };
}

function addPolys(path: Path2D, polys: readonly (readonly Pt[])[]) {
  for (const pts of polys) {
    // Same winding for every shape, so overlaps stay filled with the non-zero rule.
    const ring = signedArea(pts) < 0 ? [...pts].reverse() : pts;
    path.moveTo(ring[0][0], ring[0][1]);
    for (let k = 1; k < ring.length; k++) path.lineTo(ring[k][0], ring[k][1]);
    path.closePath();
  }
}

export function buildScene(spec: DesignSpec, profile: ProcessProfile, result: BuildResult): Scene {
  const designs: DesignScene[] = spec.designs.map((d, k) => {
    const meshPath = new Path2D();
    addPolys(meshPath, flattenLayer(result.library, result.designs[k].cell, 'mesh'));
    const idDots = new Path2D();
    // Layer-1 shapes of the grid cell itself: ID dots, and for a bare mesh the
    // window openings (cheap to flatten: no film cell below).
    addPolys(idDots, d.film.type === 'bare'
        ? flattenLayer(result.library, result.designs[k].cell, 'holes')
        : [...result.designs[k].grid.idDots, ...result.designs[k].grid.rimText],
    );
    let film: FilmScene | null = null;
    if (isHoleFilm(d.film)) {
      const f = d.film;
      const field = filmFieldDiameter(d.grid.diameter, profile);
      const rows = filmRows(f, field, clearCenterTest(f, d.grid.mesh, result.designs[k].grid.meshR));
      const aMin = rows.length ? rows[0].a : 0;
      const runsByA: (FilmRow[] | undefined)[] = [];
      for (const r of rows) (runsByA[r.a - aMin] ??= []).push(r);
      const shape: FilmScene['shape'] =
        f.type === 'round' ? { kind: 'round', r: f.diameter / 2 } : f.type === 'square' ? { kind: 'square', h: f.side / 2 } : { kind: 'slot', w: f.width, len: f.length };
      film = { lat: filmLattice(f), runsByA, aMin, shape, reach: holeReach(f), fieldR: field / 2 };
    }
    return { meshPath, idDots, film, meshR: result.designs[k].grid.meshR };
  });

  return {
    waferR: result.wafer.waferDiameter / 2,
    usableOutline: result.wafer.usableOutline,
    usableR: result.wafer.usableRadius,
    sites: result.wafer.sites.map((s) => [s.x, s.y] as const),
    siteDesign: result.wafer.sites.map((s) => s.design),
    gridR: result.grid.outerR,
    fieldR: Math.max(result.grid.outerR, ...designs.map((d) => d.film?.fieldR ?? 0)),
    designs,
    sectors: spec.designs.length > 1 ? { centre: result.wafer.sectors.centre, starts: result.wafer.sectors.starts } : null,
    marks: markScene(result),
    field: fieldScene(result),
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

function fieldScene(result: BuildResult): Scene['field'] {
  const layer1 = new Path2D();
  const layer2 = new Path2D();
  const cells = new Map(result.library.cells.map((c) => [c.name, c]));
  const top = cells.get(CELL.wafer);
  if (!top) return { layer1, layer2 };
  for (const r of top.refs) {
    if (!r.cell.startsWith('FIELD') && r.cell !== 'FRAME' && r.cell !== 'LABEL') continue;
    for (const b of cells.get(r.cell)!.boundaries) {
      const path = b.layer === 'holes' ? layer1 : layer2;
      const pts = b.pts;
      path.moveTo(pts[0][0] + r.at[0], pts[0][1] + r.at[1]);
      for (let k = 1; k < pts.length; k++) path.lineTo(pts[k][0] + r.at[0], pts[k][1] + r.at[1]);
      path.closePath();
    }
  }
  return { layer1, layer2 };
}
