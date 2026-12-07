// DesignSpec -> hierarchical Library (+ numbers for the UI and the checks).
//
// Cell hierarchy:
//   WAFER ─ SREF per site ─> GRID ─┬─ SREF ─> FILM ─ row AREFs ─> HOLE
//                                  ├─ rim pieces, clipped mesh shapes (flat)
//                                  └─ column AREFs ─> MESH_BAR0..2, MESH_FILL
import type { Boundary, Cell, Library, Pt } from './types.ts';
import { emptyCell } from './types.ts';
import type { DesignSpec } from './spec.ts';
import { filmFieldDiameter, validateSpec } from './spec.ts';
import type { ProcessProfile } from './profile.ts';
import { buildMesh } from './geometry/mesh.ts';
import { buildBars } from './geometry/bars.ts';
import { ORIENTATION_MARK, rimPieces } from './geometry/rim.ts';
import { holePolygon, placeFilm } from './geometry/film.ts';
import type { WaferLayout } from './wafer.ts';
import { waferLayout } from './wafer.ts';
import { markGeometry } from './marks.ts';
import { buildFieldLayers } from './field/layers.ts';
import type { FieldLayers } from './field/layers.ts';
import { buildStruts } from './field/struts.ts';
import type { StrutResult } from './field/struts.ts';

let fieldCache: { key: string; value: FieldLayers & { struts: StrutResult } } | null = null;

export const CELL = {
  wafer: 'WAFER',
  grid: 'GRID',
  film: 'FILM',
  hole: 'HOLE',
  meshPrefix: 'MESH_',
  alignPrefix: 'ALIGN_',
} as const;

export interface GridGeometry {
  outerR: number;
  /** Mesh radius IN_R = outerR - rim. */
  meshR: number;
  /** Mesh shapes are clipped here (middle of the rim). */
  clipR: number;
  windowPoly: Pt[];
  windowCenters: Pt[];
  windowArea: number;
  /** Every open window or slot, grid coordinates (all grid types). */
  windowPolys: Pt[][];
}

export interface BuildStats {
  windowsPerGrid: number;
  holesPerGrid: number;
  gridCount: number;
  holesOnWafer: number;
  /** Open window area / area of the gold disc. */
  openAreaFraction: number;
  /** Open window area / area inside the rim. */
  openAreaFractionInsideRim: number;
}

export interface BuildResult {
  library: Library;
  grid: GridGeometry;
  wafer: WaferLayout;
  stats: BuildStats;
  /** Bridges and spokes (null for a grid-only build). */
  struts: StrutResult | null;
}

export class SpecError extends Error {
  issues: { path: string; message: string }[];
  constructor(issues: { path: string; message: string }[]) {
    super('Invalid design: ' + issues.map((i) => `${i.path} ${i.message}`).join('; '));
    this.issues = issues;
  }
}

export interface BuildOptions {
  /** Top cell is GRID instead of WAFER (for validation against single grids). */
  gridOnly?: boolean;
  libraryName?: string;
}

export function buildDesign(spec: DesignSpec, profile: ProcessProfile, opt: BuildOptions = {}): BuildResult {
  const issues = validateSpec(spec, profile);
  if (issues.length) throw new SpecError(issues);

  const outerR = spec.grid.diameter / 2;
  const meshR = outerR - spec.grid.rimWidth;
  const clipR = meshR + spec.grid.rimWidth / 2;
  const cells: Cell[] = [];

  // Layer 2: mesh + rim.
  const meshOpt = { meshRadius: meshR, clipRadius: clipR, prefix: CELL.meshPrefix };
  const mesh = spec.grid.mesh.type === 'bars' ? buildBars(spec.grid.mesh, meshOpt) : buildMesh(spec.grid.mesh, meshOpt);
  cells.push(...mesh.cells);
  const mark = spec.grid.orientationMark.enabled;
  const rim: Boundary[] = rimPieces({
    outerR,
    innerR: meshR,
    notches: mark ? ORIENTATION_MARK.notches : [],
    notchDepth: ORIENTATION_MARK.depthFraction * spec.grid.rimWidth,
  }).map((pts) => ({ layer: 'mesh', pts }));

  const grid = emptyCell(CELL.grid);
  grid.boundaries.push(...rim, ...mesh.boundaries);
  grid.refs.push(...mesh.refs);
  grid.arrays.push(...mesh.arrays);

  // Layer 1: film holes.
  let holesPerGrid = 0;
  if (spec.film.type === 'round') {
    cells.push({ ...emptyCell(CELL.hole), boundaries: [{ layer: 'holes', pts: holePolygon(spec.film) }] });
    const film = placeFilm(spec.film, filmFieldDiameter(spec, profile), CELL.hole);
    cells.push({ ...emptyCell(CELL.film), refs: film.refs, arrays: film.arrays });
    grid.refs.push({ cell: CELL.film, at: [0, 0] });
    holesPerGrid = film.holeCount;
  }
  cells.push(grid);

  const wafer = waferLayout(spec, profile);
  let waferStruts: StrutResult | null = null;
  if (!opt.gridOnly) {
    const top = emptyCell(CELL.wafer);
    for (const s of wafer.sites) top.refs.push({ cell: CELL.grid, at: [s.x, s.y] });
    // Alignment marks: one cell per window, in wafer coordinates (each window
    // is cut differently around its neighbouring grids).
    const centres = wafer.sites.map((s) => [s.x, s.y] as const);
    wafer.marks.forEach((m, k) => {
      const g = markGeometry(profile.alignmentMarks, m, centres, wafer.gridFootprintR);
      const name = `${CELL.alignPrefix}${k + 1}`;
      cells.push({
        ...emptyCell(name),
        boundaries: [
          ...g.layer1.map((pts) => ({ layer: 'holes' as const, pts })),
          ...g.layer2.map((pts) => ({ layer: 'mesh' as const, pts })),
        ],
      });
      top.refs.push({ cell: name, at: [0, 0] });
    });
    // Layer 1 field around the grids and the layer 2 frame. It depends only on
    // the wafer (not on the mesh), so it is cached across rebuilds.
    const fieldKey = JSON.stringify([
      spec.wafer,
      wafer.gridFootprintR,
      wafer.sites.length,
      wafer.marks.map((m) => m.window),
      profile.alignmentMarks,
      profile.waferField,
    ]);
    let field = fieldCache?.key === fieldKey ? fieldCache.value : null;
    if (!field) {
      const struts = buildStruts(wafer, profile);
      field = {
        ...buildFieldLayers({
          wafer,
          marks: profile.alignmentMarks,
          framePad: profile.waferField.framePad,
          struts: struts.struts,
          prefix: '',
        }),
        struts,
      };
      fieldCache = { key: fieldKey, value: field };
    }
    waferStruts = field.struts;
    cells.push(...field.cells);
    top.refs.push(...field.refs);
    cells.push(top);
  }

  const openArea = mesh.openArea;
  return {
    library: { name: opt.libraryName ?? 'EMGRID', cells, top: opt.gridOnly ? CELL.grid : CELL.wafer },
    grid: {
      outerR,
      meshR,
      clipR,
      windowPoly: mesh.windowPoly,
      windowCenters: mesh.windowCenters,
      windowArea: mesh.windowArea,
      windowPolys: mesh.windowPolys,
    },
    wafer,
    struts: waferStruts,
    stats: {
      windowsPerGrid: mesh.windowPolys.length,
      holesPerGrid,
      gridCount: wafer.sites.length,
      holesOnWafer: holesPerGrid * wafer.sites.length,
      openAreaFraction: openArea / (Math.PI * outerR * outerR),
      openAreaFractionInsideRim: openArea / (Math.PI * meshR * meshR),
    },
  };
}
