// One place that says, per grid type and per film type, which parameters
// exist: their defaults, the Designer controls, and the named values used by
// the manifest CSV and the methods text. Standing rule (CLAUDE.md): controls,
// labels, units, (i) text, checks and methods text must match the selected
// type, and switching types must not leave values of the previous type.
import type { FilmSpec, Mesh } from './spec.ts';
import { MESH_CONVENTION_UM, isHoleFilm, supportsClearCenter } from './spec.ts';

export type MeshType = Mesh['type'];
export type FilmType = FilmSpec['type'];

/** Designer controls (each rendered by exactly one component). */
export type ControlId =
  | 'mesh-size' // square: catalog mesh dropdown / custom pitch
  | 'equivalent-mesh' // hex: equivalent mesh dropdown / custom centre spacing
  | 'bar-preset' // parallel bars: catalog preset dropdown
  | 'slot'
  | 'bar'
  | 'ring-spacing'
  | 'hub-radius'
  | 'slot-grid-preset' // slot grid: catalog opening dropdown
  | 'opening-length'
  | 'opening-width'
  | 'hole-grid-preset' // hole grid: catalog diameter dropdown
  | 'opening-diameter'
  | 'hole-diameter'
  | 'hole-side'
  | 'hole-spacing'
  | 'lattice'
  | 'film-slot-preset' // film slots: mask preset dropdown
  | 'film-slot-width'
  | 'film-slot-length'
  | 'film-slot-pitch-x'
  | 'film-slot-pitch-y'
  | 'slot-lattice'
  | 'clear-center' // hole films on square / hex meshes only
  | 'opening-offset';

/** A named parameter value for the manifest and the methods text. */
export interface ParamValue {
  key: string;
  label: string;
  value: number | string;
  unit: 'µm' | '' | '%';
}

const n = (v: number) => +v.toFixed(3);

// ---------- grid (mesh) types ----------

export function defaultMesh(type: MeshType): Mesh {
  switch (type) {
    case 'square':
      return { type: 'square', pitch: 125, bar: 40 }; // catalog 200 mesh
    case 'hex':
      // REVIEW: the "standard" hexagon of the mask 2 script (50 µm across flats + 9 µm bar).
      return { type: 'hex', pitch: 59, bar: 9 };
    case 'bars':
      return { type: 'bars', bar: 40, slot: 85 }; // catalog R200 (src/content/mesh-presets.ts)
    case 'radial':
      // REVIEW: 40 µm bars, rings 150 µm apart, 100 µm hub (definition in geometry/radial.ts).
      return { type: 'radial', bar: 40, ringSpacing: 150, hubRadius: 100 };
    case 'slot':
      return { type: 'slot', length: 2000, width: 1000 }; // Veco L2X1 (src/content/mesh-presets.ts)
    case 'hole':
      // REVIEW: 1000 µm as the default of the Veco 600 / 1000 / 1500 / 2000 µm hole grids.
      return { type: 'hole', diameter: 1000 };
  }
}

export function meshControls(mesh: Mesh): ControlId[] {
  switch (mesh.type) {
    case 'square':
      return ['mesh-size', 'bar'];
    case 'hex':
      return ['equivalent-mesh', 'bar'];
    case 'bars':
      return ['bar-preset', 'slot', 'bar'];
    case 'radial':
      return ['ring-spacing', 'hub-radius', 'bar'];
    case 'slot':
      return ['slot-grid-preset', 'opening-length', 'opening-width'];
    case 'hole':
      return ['hole-grid-preset', 'opening-diameter'];
  }
}

export function meshParams(mesh: Mesh): ParamValue[] {
  switch (mesh.type) {
    case 'square':
      return [
        { key: 'pitch', label: 'pitch', value: n(mesh.pitch), unit: 'µm' },
        { key: 'bar', label: 'bar width', value: n(mesh.bar), unit: 'µm' },
        { key: 'window', label: 'window', value: n(mesh.pitch - mesh.bar), unit: 'µm' },
        { key: 'mesh', label: 'mesh number (25000 / pitch)', value: n(MESH_CONVENTION_UM / mesh.pitch), unit: '' },
      ];
    case 'hex':
      return [
        { key: 'pitch', label: 'centre spacing', value: n(mesh.pitch), unit: 'µm' },
        { key: 'bar', label: 'bar width', value: n(mesh.bar), unit: 'µm' },
        { key: 'window', label: 'hexagon across flats', value: n(mesh.pitch - mesh.bar), unit: 'µm' },
        { key: 'mesh', label: 'equivalent mesh (25000 / centre spacing)', value: n(MESH_CONVENTION_UM / mesh.pitch), unit: '' },
      ];
    case 'bars':
      return [
        { key: 'pitch', label: 'bar pitch', value: n(mesh.bar + mesh.slot), unit: 'µm' },
        { key: 'slot', label: 'slot width', value: n(mesh.slot), unit: 'µm' },
        { key: 'bar', label: 'bar width', value: n(mesh.bar), unit: 'µm' },
      ];
    case 'radial':
      return [
        { key: 'bar', label: 'ring and spoke width', value: n(mesh.bar), unit: 'µm' },
        { key: 'ring_spacing', label: 'ring spacing (centre to centre)', value: n(mesh.ringSpacing), unit: 'µm' },
        { key: 'hub_radius', label: 'hub radius', value: n(mesh.hubRadius), unit: 'µm' },
      ];
    case 'slot':
      return [
        { key: 'opening_length', label: 'opening length (horizontal)', value: n(mesh.length), unit: 'µm' },
        { key: 'opening_width', label: 'opening width', value: n(mesh.width), unit: 'µm' },
      ];
    case 'hole':
      return [{ key: 'opening_diameter', label: 'opening diameter', value: n(mesh.diameter), unit: 'µm' }];
  }
}

export const MESH_NAMES: Record<MeshType, string> = {
  square: 'square mesh',
  hex: 'hexagonal mesh',
  bars: 'parallel bars',
  radial: 'radial mesh',
  slot: 'slot grid (one rectangular opening)',
  hole: 'hole grid (one round opening)',
};

/** Film a grid type starts with: bare for the single-opening grids (users add their own Formvar), else null (keep). */
export function defaultFilmTypeFor(type: MeshType): FilmType | null {
  return type === 'slot' || type === 'hole' ? 'bare' : null;
}

// ---------- film types ----------

export function defaultFilm(type: FilmType): FilmSpec {
  switch (type) {
    case 'round':
      // REVIEW: triangular matches the Ruby scripts (lattice :rows).
      return { type: 'round', diameter: 2, spacing: 1, lattice: 'triangular', clearCenter: 0 };
    case 'square':
      // REVIEW: 2 µm squares at 4 µm pitch on a square lattice.
      return { type: 'square', side: 2, spacing: 2, lattice: 'square', clearCenter: 0 };
    case 'slots':
      // Ruby mask 1 design 2: 2 x 6 µm slots at 5 x 9 µm, offset columns (src/content/mesh-presets.ts).
      return { type: 'slots', width: 2, length: 6, pitchX: 5, pitchY: 9, lattice: 'offset', clearCenter: 0 };
    case 'bare':
      return { type: 'bare', openingOffset: 0 };
    case 'continuous':
      return { type: 'continuous' };
  }
}

/**
 * Film controls. The hole-free centre appears only with a mesh that has
 * regular windows (square, hexagonal); without a mesh it is left out.
 */
export function filmControls(film: FilmSpec, mesh?: Mesh): ControlId[] {
  const clear: ControlId[] = isHoleFilm(film) && mesh && supportsClearCenter(mesh) ? ['clear-center'] : [];
  switch (film.type) {
    case 'round':
      return ['hole-diameter', 'hole-spacing', 'lattice', ...clear];
    case 'square':
      return ['hole-side', 'hole-spacing', 'lattice', ...clear];
    case 'slots':
      return ['film-slot-preset', 'film-slot-width', 'film-slot-length', 'film-slot-pitch-x', 'film-slot-pitch-y', 'slot-lattice', ...clear];
    case 'bare':
      return ['opening-offset'];
    case 'continuous':
      return [];
  }
}

/** The hole-free centre, named for the mesh's window shape (none when off). */
function clearParam(film: FilmSpec, mesh?: Mesh): ParamValue[] {
  if (!isHoleFilm(film) || !(film.clearCenter > 0)) return [];
  const shape = mesh?.type === 'hex' ? ' (hexagon across flats)' : mesh?.type === 'square' ? ' (square side)' : '';
  return [{ key: 'clear_center', label: `hole-free window centre${shape}`, value: n(film.clearCenter), unit: 'µm' }];
}

export function filmParams(film: FilmSpec, mesh?: Mesh): ParamValue[] {
  if (film.type === 'bare' && (mesh?.type === 'slot' || mesh?.type === 'hole')) {
    return [{ key: 'opening_offset', label: 'opening offset', value: n(film.openingOffset), unit: 'µm' }];
  }
  return [...filmOwnParams(film), ...clearParam(film, mesh)];
}

function filmOwnParams(film: FilmSpec): ParamValue[] {
  switch (film.type) {
    case 'round':
      return [
        { key: 'hole_diameter', label: 'hole diameter', value: n(film.diameter), unit: 'µm' },
        { key: 'hole_spacing', label: 'edge-to-edge spacing', value: n(film.spacing), unit: 'µm' },
        { key: 'hole_pitch', label: 'pitch', value: n(film.diameter + film.spacing), unit: 'µm' },
        { key: 'lattice', label: 'lattice', value: film.lattice, unit: '' },
      ];
    case 'square':
      return [
        { key: 'hole_side', label: 'hole side', value: n(film.side), unit: 'µm' },
        { key: 'hole_spacing', label: 'edge-to-edge spacing', value: n(film.spacing), unit: 'µm' },
        { key: 'hole_pitch', label: 'pitch', value: n(film.side + film.spacing), unit: 'µm' },
        { key: 'lattice', label: 'lattice', value: film.lattice, unit: '' },
      ];
    case 'slots':
      return [
        { key: 'slot_width', label: 'slot width', value: n(film.width), unit: 'µm' },
        { key: 'slot_length', label: 'slot length (long axis vertical, round ends)', value: n(film.length), unit: 'µm' },
        { key: 'slot_pitch_x', label: 'pitch x', value: n(film.pitchX), unit: 'µm' },
        { key: 'slot_pitch_y', label: 'pitch y', value: n(film.pitchY), unit: 'µm' },
        { key: 'lattice', label: 'lattice', value: film.lattice === 'offset' ? 'offset columns' : 'rectangular', unit: '' },
      ];
    case 'bare':
      return [{ key: 'opening_offset', label: 'window opening offset', value: n(film.openingOffset), unit: 'µm' }];
    case 'continuous':
      return [];
  }
}

export const FILM_NAMES: Record<FilmType, string> = {
  round: 'round holes',
  square: 'square holes',
  slots: 'slots (elongated holes)',
  bare: 'bare mesh (no foil)',
  continuous: 'continuous foil (no holes)',
};

/**
 * The film adjusted to a mesh: the hole-free centre is switched off on meshes
 * without regular windows, so no stale value stays behind (standing rule).
 */
export function fitFilmToMesh(film: FilmSpec, mesh: Mesh): FilmSpec {
  if (isHoleFilm(film) && film.clearCenter !== 0 && !supportsClearCenter(mesh)) return { ...film, clearCenter: 0 };
  return film;
}

/** The keys a spec object of this type has (besides "type"), for the stale-value test. */
export function ownKeys(o: object): string[] {
  return Object.keys(o)
    .filter((k) => k !== 'type')
    .sort();
}
