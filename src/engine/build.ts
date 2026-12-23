// DesignSpec -> hierarchical Library (+ numbers for the UI and the checks).
//
// Cell hierarchy (one GRID cell per design; GRID_A/_B/_C with several designs):
//   WAFER ─┬─ SREF per site ─> GRID ─┬─ SREF ─> FILM ─ row AREFs ─> HOLE
//          │                         ├─ rim pieces (+ ID dots), clipped mesh shapes
//          │                         └─ column AREFs ─> MESH_BAR0..2, MESH_FILL
//          ├─ ALIGN_1..n (alignment windows)
//          └─ FIELD_B* per grid, FIELD, FRAME (layer-1 field, layer-2 frame)
import type { Boundary, Cell, Library, Pt } from './types.ts';
import { emptyCell } from './types.ts';
import type { DesignSpec } from './spec.ts';
import { filmFieldDiameter, isHoleFilm, labelTexts, validateSpec } from './spec.ts';
import type { ProcessProfile } from './profile.ts';
import { buildMesh } from './geometry/mesh.ts';
import { buildBars } from './geometry/bars.ts';
import { idDotPolygons, rimShapes } from './geometry/rim.ts';
import { rimText } from './geometry/rimtext.ts';
import { clearCenterTest, holePolygon, placeFilm } from './geometry/film.ts';
import { buildHoleGrid, buildSlotGrid } from './geometry/opening.ts';
import { buildRadial } from './geometry/radial.ts';
import type { WaferLayout } from './wafer.ts';
import { waferLayout } from './wafer.ts';
import { markGeometry } from './marks.ts';
import { buildFieldLayers } from './field/layers.ts';
import type { FieldLayers } from './field/layers.ts';
import { buildStruts } from './field/struts.ts';
import type { StrutResult } from './field/struts.ts';
import type { AntiSliverResult } from './field/antisliver.ts';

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
  /** Design ID dots (layer-1 through-holes in the rim), grid coordinates. */
  idDots: Pt[][];
  /** Institution name strokes (layer 1, cut out of the rim), grid coordinates. */
  rimText: Pt[][];
}

export interface BuildStats {
  windowsPerGrid: number;
  holesPerGrid: number;
  /** Grids of this design (whole wafer in BuildResult.stats). */
  gridCount: number;
  holesOnWafer: number;
  /** Open window area / area of the gold disc. */
  openAreaFraction: number;
  /** Open window area / area inside the rim. */
  openAreaFractionInsideRim: number;
}

export interface DesignResult {
  /** Name of this design's grid cell (GRID, or GRID_A ... with several designs). */
  cell: string;
  grid: GridGeometry;
  stats: BuildStats;
}

export interface BuildResult {
  library: Library;
  /** Geometry of the first design (convenience; see designs[]). */
  grid: GridGeometry;
  /** Per-design results, same order as spec.designs. */
  designs: DesignResult[];
  wafer: WaferLayout;
  /** Statistics of the first design, except gridCount and holesOnWafer, which cover the whole wafer. */
  stats: BuildStats;
  /** Bridges and spokes (null for a grid-only build). */
  struts: StrutResult | null;
  /** Anti-sliver result on the layer-1 field (null for a grid-only build). */
  slivers: AntiSliverResult | null;
  /** Frame box, label ink boxes and a label problem, if any (null for a grid-only build). */
  frame: {
    box: [number, number, number, number];
    labelBoxes: [number, number, number, number][];
    labelCapBoxes: [number, number, number, number][];
    labelIssue: string | null;
  } | null;
}

export class SpecError extends Error {
  issues: { path: string; message: string }[];
  constructor(issues: { path: string; message: string }[]) {
    super('Invalid design: ' + issues.map((i) => `${i.path} ${i.message}`).join('; '));
    this.issues = issues;
  }
}

export interface BuildOptions {
  /** Top cell is one design's grid cell instead of WAFER (for validation against single grids). */
  gridOnly?: boolean;
  /** Design index for gridOnly (default 0). */
  design?: number;
  libraryName?: string;
}

/** How far (µm) mesh shapes reach into the rim. */
export const MESH_RIM_OVERLAP = 10;

const DESIGN_LETTERS = ['A', 'B', 'C'];

/** Letter of design k (A, B, C). */
export const designLetter = (k: number) => DESIGN_LETTERS[k];

/** Cell-name suffix of design k: none with a single design, _A/_B/_C otherwise. */
export function designSuffix(spec: DesignSpec, k: number): string {
  return spec.designs.length > 1 ? `_${DESIGN_LETTERS[k]}` : '';
}

function buildGrid(spec: DesignSpec, k: number, profile: ProcessProfile): { cells: Cell[]; result: DesignResult } {
  const d = spec.designs[k];
  const sfx = designSuffix(spec, k);
  const outerR = d.grid.diameter / 2;
  const meshR = outerR - d.grid.rimWidth;
  // Mesh shapes reach this far into the rim (the rim covers the overlap; it
  // starts at most 0.1 µm outside meshR). Kept small so nothing in the rim,
  // such as the design ID dots, is covered by mesh shapes.
  const clipR = meshR + Math.min(MESH_RIM_OVERLAP, d.grid.rimWidth / 2);
  const cells: Cell[] = [];

  // Layer 2: mesh + rim (with design ID dots on multi-design wafers).
  const meshOpt = {
    meshRadius: meshR,
    clipRadius: clipR,
    prefix: `${CELL.meshPrefix}${sfx ? `${DESIGN_LETTERS[k]}_` : ''}`,
    openingOffset: d.film.type === 'bare' ? d.film.openingOffset : undefined,
  };
  const m = d.grid.mesh;
  const mesh =
    m.type === 'bars'
      ? buildBars(m, meshOpt)
      : m.type === 'radial'
        ? buildRadial(m, meshOpt)
        : m.type === 'slot'
          ? buildSlotGrid(m, meshOpt)
          : m.type === 'hole'
            ? buildHoleGrid(m, meshOpt)
            : buildMesh(m, meshOpt);
  cells.push(...mesh.cells);
  // REVIEW: design k gets k + 1 dots at each angle, only when the wafer has several designs.
  const idDots =
    spec.designs.length > 1 ? idDotPolygons(outerR, d.grid.rimWidth, { ...profile.designId, count: k + 1 }) : [];
  // Institution name at the top of the rim (validated to fit, clear of the dots).
  const text = rimText(spec.institution, outerR, d.grid.rimWidth, idDots, profile.institutionText).polys;
  const rim: Boundary[] = rimShapes({ outerR, innerR: meshR }, [...idDots, ...text]).map((pts) => ({ layer: 'mesh', pts }));

  const grid = emptyCell(`${CELL.grid}${sfx}`);
  grid.boundaries.push(
    ...rim,
    ...mesh.boundaries,
    ...idDots.map((pts) => ({ layer: 'holes' as const, pts })),
    ...text.map((pts) => ({ layer: 'holes' as const, pts })),
  );
  grid.refs.push(...mesh.refs);
  grid.arrays.push(...mesh.arrays);

  // Layer 1: film holes.
  let holesPerGrid = 0;
  if (isHoleFilm(d.film)) {
    const holeName = `${CELL.hole}${sfx}`;
    const filmName = `${CELL.film}${sfx}`;
    cells.push({ ...emptyCell(holeName), boundaries: [{ layer: 'holes', pts: holePolygon(d.film) }] });
    const film = placeFilm(d.film, filmFieldDiameter(d.grid.diameter, profile), holeName, clearCenterTest(d.film, m, meshR));
    cells.push({ ...emptyCell(filmName), refs: film.refs, arrays: film.arrays });
    grid.refs.push({ cell: filmName, at: [0, 0] });
    holesPerGrid = film.holeCount;
  }
  cells.push(grid);

  const openArea = mesh.openArea;
  return {
    cells,
    result: {
      cell: grid.name,
      grid: {
        outerR,
        meshR,
        clipR,
        windowPoly: mesh.windowPoly,
        windowCenters: mesh.windowCenters,
        windowArea: mesh.windowArea,
        windowPolys: mesh.windowPolys,
        idDots,
        rimText: text,
      },
      stats: {
        windowsPerGrid: mesh.windowPolys.length,
        holesPerGrid,
        gridCount: 0,
        holesOnWafer: 0,
        openAreaFraction: openArea / (Math.PI * outerR * outerR),
        openAreaFractionInsideRim: openArea / (Math.PI * meshR * meshR),
      },
    },
  };
}

export function buildDesign(spec: DesignSpec, profile: ProcessProfile, opt: BuildOptions = {}): BuildResult {
  const issues = validateSpec(spec, profile);
  if (issues.length) throw new SpecError(issues);

  const cells: Cell[] = [];
  const designs: DesignResult[] = [];
  spec.designs.forEach((_, k) => {
    const g = buildGrid(spec, k, profile);
    cells.push(...g.cells);
    designs.push(g.result);
  });

  const wafer = waferLayout(spec, profile);
  designs.forEach((d, k) => {
    d.stats.gridCount = wafer.sites.filter((s) => s.design === k).length;
    d.stats.holesOnWafer = d.stats.holesPerGrid * d.stats.gridCount;
  });

  let waferStruts: StrutResult | null = null;
  let waferFrame: BuildResult['frame'] = null;
  let waferSlivers: AntiSliverResult | null = null;
  if (!opt.gridOnly) {
    const top = emptyCell(CELL.wafer);
    for (const s of wafer.sites) top.refs.push({ cell: designs[s.design].cell, at: [s.x, s.y] });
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
    // the wafer (not on the grid designs), so it is cached across rebuilds.
    const fieldKey = JSON.stringify([
      spec.wafer,
      wafer.gridFootprintR,
      wafer.sites.length,
      wafer.marks.map((m) => m.window),
      profile.alignmentMarks,
      profile.waferField,
      spec.designs.map((d) => d.grid.diameter),
      wafer.sites.map((s) => s.design).join(''),
      profile.plateLabels,
      spec.wafer.frame.labels ? labelTexts(spec) : null,
    ]);
    let field = fieldCache?.key === fieldKey ? fieldCache.value : null;
    if (!field) {
      const struts = buildStruts(wafer, profile, spec.designs.map((d) => d.grid.diameter / 2));
      field = {
        ...buildFieldLayers({
          wafer,
          marks: profile.alignmentMarks,
          framePad: profile.waferField.framePad,
          struts: struts.struts,
          prefix: '',
          ring: spec.wafer.frame.ring ? profile.waferField.ring : 0,
          antiSliver: { s: profile.waferField.antiSliver, minFeature: profile.minFeature, minSpacing: profile.minSpacing },
          labels: spec.wafer.frame.labels
            ? { layer1: labelTexts(spec)[0], layer2: labelTexts(spec)[1], ...profile.plateLabels }
            : null,
        }),
        struts,
      };
      fieldCache = { key: fieldKey, value: field };
    }
    waferStruts = field.struts;
    waferFrame = { box: field.frameBox, labelBoxes: field.labelBoxes, labelCapBoxes: field.labelCapBoxes, labelIssue: field.labelIssue };
    waferSlivers = field.slivers;
    cells.push(...field.cells);
    top.refs.push(...field.refs);
    cells.push(top);
  }

  const first = designs[0];
  return {
    library: { name: opt.libraryName ?? 'EMGRID', cells, top: opt.gridOnly ? designs[opt.design ?? 0].cell : CELL.wafer },
    grid: first.grid,
    designs,
    wafer,
    struts: waferStruts,
    frame: waferFrame,
    slivers: waferSlivers,
    stats: {
      ...first.stats,
      gridCount: wafer.sites.length,
      holesOnWafer: designs.reduce((a, d) => a + d.stats.holesOnWafer, 0),
    },
  };
}
