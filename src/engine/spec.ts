// DesignSpec: the single input to the engine. Plain JSON, downloadable and
// loadable. All lengths in micrometres.
import type { ProcessProfile } from './profile.ts';
import { isDrawable } from './text/text.ts';
import { idDotPolygons } from './geometry/rim.ts';
import { rimText } from './geometry/rimtext.ts';
import { holeGap } from './geometry/film.ts';
import { radialLayout, windowArc } from './geometry/radial.ts';
import { defaultFilm, defaultMesh } from './params.ts';

// Mesh number convention (commercial catalogs): mesh = 25000 / pitch in µm,
// so 200 mesh = 125 µm. See MESH_CONVENTION_UM.

export interface SquareMesh {
  type: 'square';
  /** Centre-to-centre distance of the windows. 200 mesh = 125 µm. */
  pitch: number;
  /** Bar width; the window is pitch - bar. */
  bar: number;
}

export interface HexMesh {
  type: 'hex';
  /** Centre-to-centre distance of neighbouring hexagons (flat-topped). */
  pitch: number;
  /** Bar width; the hexagon is pitch - bar across flats. */
  bar: number;
}

export interface BarsMesh {
  type: 'bars';
  /** Width of each parallel bar. */
  bar: number;
  /** Width of the open slot between bars (43–200 µm, covering the R100–R300 catalog grids). */
  slot: number;
}

/** Radial grid: solid hub, concentric rings, straight spokes (geometry/radial.ts). */
export interface RadialMesh {
  type: 'radial';
  /** Width of every ring and spoke. */
  bar: number;
  /** Ring centre to ring centre. */
  ringSpacing: number;
  /** Radius of the solid hub. */
  hubRadius: number;
}

/**
 * Slot grid: one rectangular opening, centred, long axis horizontal, in an
 * otherwise solid disc (geometry/opening.ts). The opening stays inside the
 * rim, so it never reaches the institution name.
 */
export interface SlotGridMesh {
  type: 'slot';
  /** Opening length (horizontal), µm. Veco L2X1: 2000. */
  length: number;
  /** Opening width (vertical), µm. Veco L2X1: 1000. */
  width: number;
}

/** Hole grid: one round opening, centred, in an otherwise solid disc. */
export interface HoleGridMesh {
  type: 'hole';
  /** Opening diameter, µm. */
  diameter: number;
}

/** Catalog convention: mesh number = MESH_CONVENTION_UM / pitch (µm). */
export const MESH_CONVENTION_UM = 25000;

/** Mesh types with bars (all except the single-opening slot and hole grids). */
export type BarMesh = SquareMesh | HexMesh | BarsMesh | RadialMesh;

export function hasBars(mesh: Mesh): mesh is BarMesh {
  return mesh.type !== 'slot' && mesh.type !== 'hole';
}

/** Smallest window opening of a mesh (slot width, window, or the smallest radial window). */
export function smallestOpening(mesh: Mesh, meshR: number): number {
  switch (mesh.type) {
    case 'bars':
      return mesh.slot;
    case 'radial':
      return radialLayout(mesh, meshR).minWindow;
    case 'slot':
      return Math.min(mesh.width, mesh.length);
    case 'hole':
      return mesh.diameter;
    default:
      return mesh.pitch - mesh.bar;
  }
}

/**
 * Widest span a foil has to bridge over any opening of the mesh, µm: the
 * smaller dimension of the widest opening (window or hexagon across flats,
 * slot width, opening width or diameter; for a radial grid the largest band
 * depth or outer-edge width, whichever is smaller).
 */
export function largestFoilSpan(mesh: Mesh, meshR: number): number {
  switch (mesh.type) {
    case 'bars':
      return mesh.slot;
    case 'radial': {
      const lay = radialLayout(mesh, meshR);
      return Math.max(...lay.bands.map((b) => Math.min(b.rOut - b.rIn, windowArc(b.rOut, b.spokes, mesh.bar))));
    }
    case 'slot':
      return Math.min(mesh.width, mesh.length);
    case 'hole':
      return mesh.diameter;
    default:
      return mesh.pitch - mesh.bar;
  }
}

/** Meshes with regular windows, where films can leave a hole-free centre in each window. */
export function supportsClearCenter(mesh: Mesh): mesh is SquareMesh | HexMesh {
  return mesh.type === 'square' || mesh.type === 'hex';
}

/** Distance from the grid centre to the farthest point of a slot or hole grid's opening. */
export function openingReach(mesh: SlotGridMesh | HoleGridMesh): number {
  return mesh.type === 'hole' ? mesh.diameter / 2 : Math.hypot(mesh.length / 2, mesh.width / 2);
}

/** Window size: square side, or hexagon across flats. */
export function meshWindow(mesh: SquareMesh | HexMesh): number {
  return mesh.pitch - mesh.bar;
}

/** Open fraction of the infinite lattice: (window / pitch)^2 for both lattices. */
export function latticeOpenFraction(mesh: SquareMesh | HexMesh): number {
  return (meshWindow(mesh) / mesh.pitch) ** 2;
}

export type Mesh = SquareMesh | HexMesh | BarsMesh | RadialMesh | SlotGridMesh | HoleGridMesh;

export interface GridSpec {
  /** Grid diameter = the physical gold disc (layer 2). Ruby scripts: 2 x 1504.5 = 3009 µm. */
  diameter: number;
  /** Width of the solid rim. */
  rimWidth: number;
  mesh: Mesh;
}

export type FilmLattice = 'triangular' | 'square';

export interface RoundHoleFilm {
  type: 'round';
  /** Hole diameter ("R2/1": 2). */
  diameter: number;
  /** Edge-to-edge spacing between holes ("R2/1": 1). Pitch = diameter + spacing. */
  spacing: number;
  lattice: FilmLattice;
  /** Hole-free centre in each mesh window, µm (0 = off). See ClearCenter. */
  clearCenter: number;
  // The hole field is not a user parameter: it is the grid diameter plus the
  // process profile's holeFieldMargin (see filmFieldDiameter()).
}

export interface SquareHoleFilm {
  type: 'square';
  /** Side of each square hole, µm. */
  side: number;
  /** Edge-to-edge spacing between holes along a row, µm. Pitch = side + spacing. */
  spacing: number;
  lattice: FilmLattice;
  /** Hole-free centre in each mesh window, µm (0 = off). */
  clearCenter: number;
}

/**
 * Offset columns: odd columns shifted by half the y pitch (Ruby mask 1,
 * lattice :cols). Rectangular: rows and columns.
 */
export type SlotLattice = 'offset' | 'rectangular';

/**
 * Elongated holes (Ruby mask 1 "slot"): long axis vertical, semicircular
 * ends, placed in columns.
 */
export interface ElongatedFilm {
  type: 'elongated';
  /** Hole width, µm. */
  width: number;
  /** Total hole length including the rounded ends, µm. */
  length: number;
  /** Column spacing (centre to centre), µm. */
  pitchX: number;
  /** Spacing of holes along a column (centre to centre), µm. */
  pitchY: number;
  lattice: SlotLattice;
  /** Hole-free centre in each mesh window, µm (0 = off). */
  clearCenter: number;
}

// ClearCenter (Ruby mask 1 clear_center): on square and hexagonal meshes, no
// film hole whose centre lies in the middle of a window: a hexagon of that
// size across flats (hex windows) or a square of that side (square windows).
// Only windows kept inside the mesh radius are cleared.

/** Films with a regular hole lattice on layer 1. */
export type HoleFilm = RoundHoleFilm | SquareHoleFilm | ElongatedFilm;

export function isHoleFilm(f: FilmSpec): f is HoleFilm {
  return f.type === 'round' || f.type === 'square' || f.type === 'elongated';
}

/** Hole size across: diameter (round), side (square) or width (slots). */
export function holeSize(f: HoleFilm): number {
  return f.type === 'round' ? f.diameter : f.type === 'square' ? f.side : f.width;
}

/**
 * Bare mesh: the foil is removed in every mesh window (layer 1 fills the
 * windows), but stays under the bars and the rim, where the Ti/Au is the
 * plating seed for the mesh.
 */
export interface BareMeshFilm {
  type: 'bare';
  /**
   * Grows (positive) or shrinks (negative) each layer-1 opening relative to
   * its window, µm, to allow for misalignment between the layers.
   */
  openingOffset: number;
}

/** Continuous foil: layer 1 stays empty inside the grid. */
export interface ContinuousFilm {
  type: 'continuous';
}

export type FilmSpec = RoundHoleFilm | SquareHoleFilm | ElongatedFilm | BareMeshFilm | ContinuousFilm;

export interface FrameSpec {
  /** Layer-1 ring around the whole design (Ruby frame ring). */
  ring: boolean;
  /** Layer labels in the bottom-left corner of the frame. */
  labels: boolean;
  /** Text drawn on layer 1 ("" = automatic: "<name> - Layer1 - Holes"). */
  layer1Label: string;
  /** Text cut out of layer 2 ("" = automatic: "<name> - Layer2 - Mesh"). */
  layer2Label: string;
}

export interface WaferSpec {
  /** Id from the process profile's waferSizes, e.g. "4in". */
  size: string;
  /** Centre-to-centre distance of grids on the hexagonal wafer lattice. */
  pitch: number;
  frame: FrameSpec;
}

export function defaultFrame(): FrameSpec {
  return { ring: true, labels: true, layer1Label: '', layer2Label: '' };
}

/** The label texts actually drawn. */
export function labelTexts(spec: DesignSpec): [string, string] {
  const f = spec.wafer.frame;
  return [f.layer1Label || `${spec.name} - Layer1 - Holes`, f.layer2Label || `${spec.name} - Layer2 - Mesh`];
}

/** One grid design: the grid (layer 2) and its film (layer 1). */
export interface GridDesign {
  name: string;
  grid: GridSpec;
  film: FilmSpec;
}

/** Most designs a wafer can hold (one per sector). */
export const MAX_DESIGNS = 3;

export interface DesignSpec {
  version: 2;
  name: string;
  /**
   * 1 to 3 designs. With more than one, the wafer is split into that many
   * sectors (Ruby design_for) and each grid gets design ID dots in its rim.
   * All designs share the grid diameter (the wafer layout is built around it).
   */
  designs: GridDesign[];
  /**
   * Institution name in the top of every grid's rim (layer 1, cut out of
   * layer 2). It reads mirrored from the back, so it shows which side is up.
   * "" = none (the grid then has no side indicator).
   */
  institution: string;
  /**
   * How the wafer will be exposed. Photomask (mask aligner) is the validated
   * route; maskless (direct write) is pending its test exposure. Sets the
   * frame defaults, the protocol tab and the methods text; the GDSII is the
   * same for both. Specs saved before this field load as photomask.
   */
  fabrication: Fabrication;
  wafer: WaferSpec;
}

export type Fabrication = 'photomask' | 'maskless';
export const FABRICATIONS: readonly Fabrication[] = ['photomask', 'maskless'];

/** Frame ring and plate labels by route: on for photomask plates, off for direct write. */
export function frameDefaultsFor(f: Fabrication): Pick<FrameSpec, 'ring' | 'labels'> {
  return f === 'photomask' ? { ring: true, labels: true } : { ring: false, labels: false };
}

/** Version 1 (one design at the top level), still accepted by loadSpec. */
export interface DesignSpecV1 {
  version: 1;
  name: string;
  grid: GridSpec;
  film: FilmSpec;
  wafer: WaferSpec;
}

export function defaultDesign(name = 'Design A'): GridDesign {
  return {
    name,
    grid: { diameter: 3009, rimWidth: 215, mesh: defaultMesh('square') },
    film: defaultFilm('round'),
  };
}

/** Defaults follow the Ruby reference scripts (mask 2 rim, catalog 200 mesh). */
export function defaultSpec(): DesignSpec {
  return {
    version: 2,
    name: 'Untitled grid',
    designs: [defaultDesign()],
    institution: 'TECHNION',
    fabrication: 'photomask',
    wafer: { size: '4in', pitch: 3440, frame: defaultFrame() },
  };
}

/** Accept a spec of any supported version and return the current version. */
export function loadSpec(json: unknown): DesignSpec {
  const s = json as DesignSpec | DesignSpecV1;
  // The old "none" film left layer 1 empty, i.e. a continuous foil.
  // Hole films saved before the hole-free centre existed get it switched off.
  // The film type "slots" was renamed "elongated" (elongated holes).
  const film = (raw: FilmSpec | { type: 'none' } | (Omit<ElongatedFilm, 'type'> & { type: 'slots' })): FilmSpec => {
    const f = (raw.type === 'slots' ? { ...raw, type: 'elongated' } : raw) as FilmSpec | { type: 'none' };
    return f.type === 'none' ? { type: 'continuous' } : isHoleFilm(f) ? { ...f, clearCenter: f.clearCenter ?? 0 } : f;
  };
  // Specs saved before the frame options existed get the defaults.
  const wafer = (w: WaferSpec): WaferSpec => ({ ...w, frame: { ...defaultFrame(), ...w.frame } });
  // The rim notches were removed (the institution name shows the side now).
  const grid = (g: GridSpec & { orientationMark?: unknown }): GridSpec => {
    const { orientationMark: _drop, ...rest } = g;
    void _drop;
    return rest;
  };
  if (s && s.version === 1) {
    return {
      version: 2,
      name: s.name,
      designs: [{ name: 'Design A', grid: grid(s.grid), film: film(s.film) }],
      institution: 'TECHNION',
      fabrication: 'photomask',
      wafer: wafer(s.wafer),
    };
  }
  if (s && s.version === 2) {
    return {
      ...s,
      designs: s.designs.map((d) => ({ ...d, grid: grid(d.grid), film: film(d.film) })),
      institution: s.institution ?? 'TECHNION',
      // Specs saved before the route choice were made for photomasks (frame and labels on).
      fabrication: s.fabrication ?? 'photomask',
      wafer: wafer(s.wafer),
    };
  }
  throw new Error('unsupported design spec version');
}

export interface SpecIssue {
  path: string;
  message: string;
}

function checkRange(issues: SpecIssue[], path: string, v: number, r: { min: number; max: number }) {
  if (typeof v !== 'number' || !Number.isFinite(v)) issues.push({ path, message: 'must be a number' });
  else if (v < r.min || v > r.max) issues.push({ path, message: `must be between ${r.min} and ${r.max} µm` });
}

/**
 * Checks that the spec is well-formed and inside the process profile's
 * parameter ranges. An empty list means the engine can build it.
 * Paths of per-design issues start with "designs.<k>.".
 */
export function validateSpec(spec: DesignSpec, profile: ProcessProfile): SpecIssue[] {
  const issues: SpecIssue[] = [];
  const L = profile.limits;
  if (spec.version !== 2) issues.push({ path: 'version', message: 'unsupported spec version' });
  if (!Array.isArray(spec.designs) || spec.designs.length < 1 || spec.designs.length > MAX_DESIGNS) {
    issues.push({ path: 'designs', message: `a wafer holds 1 to ${MAX_DESIGNS} designs` });
    return issues;
  }

  spec.designs.forEach((d, k) => {
    const at = (p: string) => `designs.${k}.${p}`;
    const g = d.grid;
    checkRange(issues, at('grid.diameter'), g.diameter, L.gridDiameter);
    if (k > 0 && g.diameter !== spec.designs[0].grid.diameter) {
      issues.push({ path: at('grid.diameter'), message: 'all designs on a wafer share the grid diameter' });
    }
    checkRange(issues, at('grid.rimWidth'), g.rimWidth, L.rimWidth);
    if (g.rimWidth >= g.diameter / 2) issues.push({ path: at('grid.rimWidth'), message: 'rim is wider than the grid radius' });

    if (!profile.supportedGridTypes.includes(g.mesh.type)) {
      issues.push({ path: at('grid.mesh.type'), message: `mesh type "${g.mesh.type}" is not supported by this process` });
    }
    if (g.mesh.type === 'square' || g.mesh.type === 'hex') {
      checkRange(issues, at('grid.mesh.pitch'), g.mesh.pitch, g.mesh.type === 'square' ? L.squarePitch : L.hexPitch);
      checkRange(issues, at('grid.mesh.bar'), g.mesh.bar, L.meshBar);
      if (g.mesh.bar >= g.mesh.pitch) issues.push({ path: at('grid.mesh.bar'), message: 'bar must be narrower than the pitch' });
    } else if (g.mesh.type === 'bars') {
      checkRange(issues, at('grid.mesh.bar'), g.mesh.bar, L.meshBar);
      checkRange(issues, at('grid.mesh.slot'), g.mesh.slot, L.slotWidth);
    } else if (g.mesh.type === 'radial') {
      checkRange(issues, at('grid.mesh.bar'), g.mesh.bar, L.meshBar);
      checkRange(issues, at('grid.mesh.ringSpacing'), g.mesh.ringSpacing, L.ringSpacing);
      checkRange(issues, at('grid.mesh.hubRadius'), g.mesh.hubRadius, L.hubRadius);
      const lay = radialLayout(g.mesh, g.diameter / 2 - g.rimWidth);
      if (lay.issue) {
        const field = /hub/.test(lay.issue) ? 'hubRadius' : 'ringSpacing';
        issues.push({ path: at(`grid.mesh.${field}`), message: lay.issue });
      }
    } else if (g.mesh.type === 'slot' || g.mesh.type === 'hole') {
      const meshR = g.diameter / 2 - g.rimWidth;
      const field = g.mesh.type === 'slot' ? 'length' : 'diameter';
      if (g.mesh.type === 'slot') {
        checkRange(issues, at('grid.mesh.length'), g.mesh.length, L.gridOpening);
        checkRange(issues, at('grid.mesh.width'), g.mesh.width, L.gridOpening);
        if (g.mesh.width > g.mesh.length) issues.push({ path: at('grid.mesh.width'), message: 'width must not exceed the length' });
      } else {
        checkRange(issues, at('grid.mesh.diameter'), g.mesh.diameter, L.gridOpening);
      }
      // Inside the rim, so it never reaches the institution name or the ID dots.
      if (openingReach(g.mesh) > meshR) {
        issues.push({ path: at(`grid.mesh.${field}`), message: `the opening reaches into the rim: it must fit inside ${+(2 * meshR).toFixed(1)} µm` });
      }
    }

    const f = d.film;
    if (!profile.supportedFilmTypes.includes(f.type)) {
      issues.push({ path: at('film.type'), message: `film type "${f.type}" is not supported by this process` });
    }
    if (f.type === 'bare') {
      checkRange(issues, at('film.openingOffset'), f.openingOffset, L.openingOffset);
      const smallest = smallestOpening(g.mesh, g.diameter / 2 - g.rimWidth);
      if (f.openingOffset <= -smallest / 2) {
        issues.push({ path: at('film.openingOffset'), message: 'openings would vanish: offset must be more than -window/2' });
      }
      if (hasBars(g.mesh) && f.openingOffset >= g.mesh.bar / 2) {
        issues.push({ path: at('film.openingOffset'), message: 'openings would meet across the bars: offset must be less than bar/2' });
      }
    }
    if (f.type === 'round' || f.type === 'square') {
      if (f.type === 'round') checkRange(issues, at('film.diameter'), f.diameter, L.holeDiameter);
      else checkRange(issues, at('film.side'), f.side, L.holeSide);
      checkRange(issues, at('film.spacing'), f.spacing, L.holeSpacing);
      if (f.lattice !== 'triangular' && f.lattice !== 'square') {
        issues.push({ path: at('film.lattice'), message: 'lattice must be "triangular" or "square"' });
      } else if (holeGap(f) <= 0) {
        issues.push({ path: at('film.spacing'), message: 'holes in neighbouring rows overlap: increase the spacing or use the square lattice' });
      }
    }
    if (f.type === 'elongated') {
      checkRange(issues, at('film.width'), f.width, L.filmSlotWidth);
      checkRange(issues, at('film.length'), f.length, L.filmSlotLength);
      checkRange(issues, at('film.pitchX'), f.pitchX, L.filmSlotPitch);
      checkRange(issues, at('film.pitchY'), f.pitchY, L.filmSlotPitch);
      if (f.length <= f.width) issues.push({ path: at('film.length'), message: 'an elongated hole must be longer than it is wide (use round holes otherwise)' });
      if (f.lattice !== 'offset' && f.lattice !== 'rectangular') {
        issues.push({ path: at('film.lattice'), message: 'lattice must be "offset" or "rectangular"' });
      } else if (f.pitchX <= f.width) {
        issues.push({ path: at('film.pitchX'), message: 'neighbouring columns overlap: pitch x must be larger than the hole width' });
      } else if (f.pitchY <= f.length) {
        issues.push({ path: at('film.pitchY'), message: 'holes in a column overlap: pitch y must be larger than the hole length' });
      } else if (holeGap(f) <= 0) {
        issues.push({ path: at('film.pitchX'), message: 'holes in neighbouring columns overlap: increase pitch x or use the rectangular lattice' });
      }
    }
    if (isHoleFilm(f) && f.clearCenter !== 0) {
      if (!supportsClearCenter(g.mesh)) {
        issues.push({ path: at('film.clearCenter'), message: 'a hole-free window centre needs a square or hexagonal mesh' });
      } else {
        checkRange(issues, at('film.clearCenter'), f.clearCenter, L.clearCenter);
        if (f.clearCenter >= meshWindow(g.mesh)) {
          issues.push({ path: at('film.clearCenter'), message: `the hole-free centre must be smaller than the window (${+meshWindow(g.mesh).toFixed(3)} µm)` });
        }
      }
    }
  });

  // Institution name: must be drawable and fit in every design's rim, clear of the ID dots.
  spec.designs.forEach((d, k) => {
    const dots =
      spec.designs.length > 1 ? idDotPolygons(d.grid.diameter / 2, d.grid.rimWidth, { ...profile.designId, count: k + 1 }) : [];
    const t = rimText(spec.institution, d.grid.diameter / 2, d.grid.rimWidth, dots, profile.institutionText);
    if (t.issue && !issues.some((i) => i.path === 'institution')) issues.push({ path: 'institution', message: t.issue });
  });

  if (!FABRICATIONS.includes(spec.fabrication)) {
    issues.push({ path: 'fabrication', message: 'fabrication must be "photomask" or "maskless"' });
  }
  const w = spec.wafer;
  if (!profile.waferSizes.some((s) => s.id === w.size)) {
    issues.push({ path: 'wafer.size', message: `unknown wafer size "${w.size}"` });
  }
  checkRange(issues, 'wafer.pitch', w.pitch, L.waferPitch);
  if (w.frame.labels) {
    const [t1, t2] = labelTexts(spec);
    for (const [path, t] of [['wafer.frame.layer1Label', t1], ['wafer.frame.layer2Label', t2]] as const) {
      if (!isDrawable(t)) issues.push({ path, message: 'labels can only use printable ASCII characters' });
    }
  }
  // Neighbouring hole fields must stay apart by at least the minimum spacing,
  // so the removed layer-1 strip between them survives (and grids don't overlap).
  const minPitch = minWaferPitch(spec, profile);
  if (w.pitch < minPitch - 1e-9) {
    issues.push({
      path: 'wafer.pitch',
      message: `hole fields of neighbouring grids touch: spacing must be at least ${+minPitch.toFixed(3)} µm for this grid diameter`,
    });
  }
  return issues;
}

/**
 * Diameter of the perforated hole field: the grid diameter plus the process
 * margin on each side. Holes overshoot the gold disc so they still reach the
 * rim when the two layers are misaligned (Ruby: 3009 + 2 x 20.5 = 3050 µm).
 */
export function filmFieldDiameter(gridDiameter: number, profile: ProcessProfile): number {
  return gridDiameter + 2 * profile.holeFieldMargin;
}

/**
 * Diameter reserved for one grid on the wafer: the hole field (grid diameter
 * + margin), for every film type, so the wafer layout does not depend on the
 * film (decision with Ben, matches the Ruby hole_field_r).
 */
/** Smallest grid spacing that leaves the minimum spacing between neighbouring hole fields. */
export function minWaferPitch(spec: DesignSpec, profile: ProcessProfile): number {
  return gridFootprintDiameter(spec, profile) + profile.minSpacing;
}

export function gridFootprintDiameter(spec: DesignSpec, profile: ProcessProfile): number {
  return Math.max(...spec.designs.map((d) => Math.max(d.grid.diameter, filmFieldDiameter(d.grid.diameter, profile))));
}
