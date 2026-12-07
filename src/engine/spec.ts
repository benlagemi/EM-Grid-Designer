// DesignSpec: the single input to the engine. Plain JSON, downloadable and
// loadable. All lengths in micrometres.
import type { ProcessProfile } from './profile.ts';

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
  /** Width of the open slot between bars (catalog range 43–117 µm). */
  slot: number;
}

/** Catalog convention: mesh number = MESH_CONVENTION_UM / pitch (µm). */
export const MESH_CONVENTION_UM = 25000;

/** Window size: square side, or hexagon across flats. */
export function meshWindow(mesh: SquareMesh | HexMesh): number {
  return mesh.pitch - mesh.bar;
}

/** Open fraction of the infinite lattice: (window / pitch)^2 for both lattices. */
export function latticeOpenFraction(mesh: SquareMesh | HexMesh): number {
  return (meshWindow(mesh) / mesh.pitch) ** 2;
}

export type Mesh = SquareMesh | HexMesh | BarsMesh;

export interface GridSpec {
  /** Grid diameter = the physical gold disc (layer 2). Ruby scripts: 2 x 1504.5 = 3009 µm. */
  diameter: number;
  /** Width of the solid rim. */
  rimWidth: number;
  mesh: Mesh;
  /** Asymmetric pair of notches in the rim, to tell the grid's sides apart. */
  orientationMark: { enabled: boolean };
}

export type FilmLattice = 'triangular' | 'square';

export interface RoundHoleFilm {
  type: 'round';
  /** Hole diameter ("R2/1": 2). */
  diameter: number;
  /** Edge-to-edge spacing between holes ("R2/1": 1). Pitch = diameter + spacing. */
  spacing: number;
  lattice: FilmLattice;
  // The hole field is not a user parameter: it is the grid diameter plus the
  // process profile's holeFieldMargin (see filmFieldDiameter()).
}

export interface NoFilm {
  type: 'none';
}

export type FilmSpec = RoundHoleFilm | NoFilm;

export interface WaferSpec {
  /** Id from the process profile's waferSizes, e.g. "4in". */
  size: string;
  /** Centre-to-centre distance of grids on the hexagonal wafer lattice. */
  pitch: number;
}

export interface DesignSpec {
  version: 1;
  name: string;
  grid: GridSpec;
  film: FilmSpec;
  wafer: WaferSpec;
}

/** Defaults follow the Ruby reference scripts (mask 2 rim, mask 1 "D3" 200 mesh). */
export function defaultSpec(): DesignSpec {
  return {
    version: 1,
    name: 'Untitled grid',
    grid: {
      diameter: 3009,
      rimWidth: 215,
      mesh: { type: 'square', pitch: 125, bar: 40 }, // catalog 200 mesh
      orientationMark: { enabled: true },
    },
    film: {
      type: 'round',
      diameter: 2,
      spacing: 1,
      // REVIEW: triangular matches the Ruby scripts (lattice :rows). Check
      // whether commercial R2/1 foils use a square or a triangular array.
      lattice: 'triangular',
    },
    wafer: { size: '4in', pitch: 3440 },
  };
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
 * (Fabrication design checks such as min feature come later in engine/checks.)
 */
export function validateSpec(spec: DesignSpec, profile: ProcessProfile): SpecIssue[] {
  const issues: SpecIssue[] = [];
  const L = profile.limits;
  const g = spec.grid;
  if (spec.version !== 1) issues.push({ path: 'version', message: 'unsupported spec version' });

  checkRange(issues, 'grid.diameter', g.diameter, L.gridDiameter);
  checkRange(issues, 'grid.rimWidth', g.rimWidth, L.rimWidth);
  if (g.rimWidth >= g.diameter / 2) issues.push({ path: 'grid.rimWidth', message: 'rim is wider than the grid radius' });

  if (!profile.supportedGridTypes.includes(g.mesh.type)) {
    issues.push({ path: 'grid.mesh.type', message: `mesh type "${g.mesh.type}" is not supported by this process` });
  }
  if (g.mesh.type === 'square' || g.mesh.type === 'hex') {
    checkRange(issues, 'grid.mesh.pitch', g.mesh.pitch, g.mesh.type === 'square' ? L.squarePitch : L.hexPitch);
    checkRange(issues, 'grid.mesh.bar', g.mesh.bar, L.meshBar);
    if (g.mesh.bar >= g.mesh.pitch) issues.push({ path: 'grid.mesh.bar', message: 'bar must be narrower than the pitch' });
  } else if (g.mesh.type === 'bars') {
    checkRange(issues, 'grid.mesh.bar', g.mesh.bar, L.meshBar);
    checkRange(issues, 'grid.mesh.slot', g.mesh.slot, L.slotWidth);
  }

  const f = spec.film;
  if (!profile.supportedFilmTypes.includes(f.type)) {
    issues.push({ path: 'film.type', message: `film type "${f.type}" is not supported by this process` });
  }
  if (f.type === 'round') {
    checkRange(issues, 'film.diameter', f.diameter, L.holeDiameter);
    checkRange(issues, 'film.spacing', f.spacing, L.holeSpacing);
    if (f.lattice !== 'triangular' && f.lattice !== 'square') {
      issues.push({ path: 'film.lattice', message: 'lattice must be "triangular" or "square"' });
    }
  }

  const w = spec.wafer;
  if (!profile.waferSizes.some((s) => s.id === w.size)) {
    issues.push({ path: 'wafer.size', message: `unknown wafer size "${w.size}"` });
  }
  checkRange(issues, 'wafer.pitch', w.pitch, L.waferPitch);
  const foot = gridFootprintDiameter(spec, profile);
  if (w.pitch < foot) {
    issues.push({ path: 'wafer.pitch', message: `grids overlap: pitch must be at least ${foot} µm` });
  }
  return issues;
}

/**
 * Diameter of the perforated hole field: the grid diameter plus the process
 * margin on each side. Holes overshoot the gold disc so they still reach the
 * rim when the two layers are misaligned (Ruby: 3009 + 2 x 20.5 = 3050 µm).
 */
export function filmFieldDiameter(spec: DesignSpec, profile: ProcessProfile): number {
  return spec.grid.diameter + 2 * profile.holeFieldMargin;
}

/** Diameter of everything drawn for one grid (gold disc, or the hole field if larger). */
export function gridFootprintDiameter(spec: DesignSpec, profile: ProcessProfile): number {
  return spec.film.type === 'round' ? Math.max(spec.grid.diameter, filmFieldDiameter(spec, profile)) : spec.grid.diameter;
}
