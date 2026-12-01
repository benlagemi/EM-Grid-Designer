// DesignSpec: the single input to the engine. Plain JSON, downloadable and
// loadable. All lengths in micrometres.
import type { ProcessProfile } from './profile.ts';

export interface SquareMesh {
  type: 'square';
  /** Centre-to-centre distance of the windows. 200 mesh = 125 µm. */
  pitch: number;
  /** Bar width; the window is pitch - bar. */
  bar: number;
}

export interface HexMesh {
  type: 'hex';
  /** Window size across flats (flat-topped hexagons). */
  window: number;
  /** Bar width; the honeycomb pitch is window + bar. */
  bar: number;
}

export type Mesh = SquareMesh | HexMesh;

export interface GridSpec {
  /** Diameter of the gold disc (layer 2). Ruby scripts: 2 x 1504.5 = 3009 µm. */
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
  /**
   * Diameter of the perforated area. The Ruby scripts use 3050 µm: larger than
   * the gold disc, so a ~20 µm perforated ring outside the rim is where the
   * bridges tear off during release.
   */
  fieldDiameter: number;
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
      mesh: { type: 'square', pitch: 125, bar: 35 },
      orientationMark: { enabled: true },
    },
    film: {
      type: 'round',
      diameter: 2,
      spacing: 1,
      // REVIEW: triangular matches the Ruby scripts (lattice :rows). Check
      // whether commercial R2/1 foils use a square or a triangular array.
      lattice: 'triangular',
      fieldDiameter: 3050,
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
  if (g.mesh.type === 'square') {
    checkRange(issues, 'grid.mesh.pitch', g.mesh.pitch, L.squarePitch);
    checkRange(issues, 'grid.mesh.bar', g.mesh.bar, L.meshBar);
    if (g.mesh.bar >= g.mesh.pitch) issues.push({ path: 'grid.mesh.bar', message: 'bar must be narrower than the pitch' });
  } else if (g.mesh.type === 'hex') {
    checkRange(issues, 'grid.mesh.window', g.mesh.window, L.hexWindow);
    checkRange(issues, 'grid.mesh.bar', g.mesh.bar, L.meshBar);
  }

  const f = spec.film;
  if (!profile.supportedFilmTypes.includes(f.type)) {
    issues.push({ path: 'film.type', message: `film type "${f.type}" is not supported by this process` });
  }
  if (f.type === 'round') {
    checkRange(issues, 'film.diameter', f.diameter, L.holeDiameter);
    checkRange(issues, 'film.spacing', f.spacing, L.holeSpacing);
    checkRange(issues, 'film.fieldDiameter', f.fieldDiameter, L.filmFieldDiameter);
    if (f.lattice !== 'triangular' && f.lattice !== 'square') {
      issues.push({ path: 'film.lattice', message: 'lattice must be "triangular" or "square"' });
    }
  }

  const w = spec.wafer;
  if (!profile.waferSizes.some((s) => s.id === w.size)) {
    issues.push({ path: 'wafer.size', message: `unknown wafer size "${w.size}"` });
  }
  checkRange(issues, 'wafer.pitch', w.pitch, L.waferPitch);
  if (w.pitch < gridFootprintDiameter(spec)) {
    issues.push({ path: 'wafer.pitch', message: `grids overlap: pitch must be at least ${gridFootprintDiameter(spec)} µm` });
  }
  return issues;
}

/** Diameter of everything drawn for one grid (gold disc or perforated field). */
export function gridFootprintDiameter(spec: DesignSpec): number {
  return Math.max(spec.grid.diameter, spec.film.type === 'round' ? spec.film.fieldDiameter : 0);
}
