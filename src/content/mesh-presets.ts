// Standard mesh sizes from the commercial grid catalog. Catalog convention:
// mesh number = 25000 / pitch (µm), with the pitch rounded to whole µm as the
// catalogs list it. Ben edits this table directly.

export interface MeshPreset {
  mesh: number;
  /** Catalog pitch, µm. */
  pitch: number;
  /** Default bar width for this mesh, µm (square mesh). */
  bar: number;
}

export const SQUARE_MESH_PRESETS: MeshPreset[] = [
  { mesh: 75, pitch: 333, bar: 50 },
  { mesh: 100, pitch: 250, bar: 50 },
  { mesh: 150, pitch: 167, bar: 50 },
  { mesh: 200, pitch: 125, bar: 40 },
  { mesh: 400, pitch: 63, bar: 33 },
];

/** Parallel bar grid from the commercial catalog. */
export interface BarPreset {
  /** Catalog code. */
  code: string;
  /** Bar pitch (bar + slot), µm. */
  pitch: number;
  slot: number;
  bar: number;
  /** Shown next to the preset (where the catalog differs or is unclear). */
  note?: string;
}

// Source: EMS / Veco specimen grids listing (emsdiasum.com/veco-specimen-grids),
// parallel bar grids. REVIEW
export const BAR_PRESETS: BarPreset[] = [
  { code: 'R100', pitch: 250, slot: 200, bar: 50, note: 'listed as HDR100' },
  { code: 'R200', pitch: 125, slot: 85, bar: 40 },
  {
    code: 'R300',
    pitch: 83,
    slot: 45,
    bar: 38,
    // REVIEW: Veco lists R300 with pitch 85 µm, slot 45 µm and bar 38 µm, which do not add up
    // (45 + 38 = 83). We keep slot and bar as listed, so the pitch here is 83 µm.
    note: 'Veco lists the pitch as 85 µm; slot 45 + bar 38 gives 83 µm',
  },
];

/** Default parallel bar grid: R200. */
export const DEFAULT_BAR_PRESET = BAR_PRESETS[1];

/** Slot grid from the commercial catalog: one rectangular opening. */
export interface SlotGridPreset {
  /** Catalog code or name. */
  code: string;
  /** Opening length (horizontal) and width, µm. */
  length: number;
  width: number;
}

// Source: Veco slot grids (EMS / Veco specimen grids listing). REVIEW: the
// catalog code of the 2 x 0.6 mm slot.
export const SLOT_GRID_PRESETS: SlotGridPreset[] = [
  { code: 'L2X1', length: 2000, width: 1000 },
  { code: '2 × 0.6 mm', length: 2000, width: 600 },
];

/** Hole grid from the commercial catalog: one round opening, µm. REVIEW: Veco 600 / 1000 / 1500 / 2000 µm. */
export const HOLE_GRID_PRESETS: number[] = [600, 1000, 1500, 2000];

/** Film slot pattern from our reference masks. */
export interface FilmSlotPreset {
  label: string;
  width: number;
  length: number;
  pitchX: number;
  pitchY: number;
}

// Ruby mask 1 ("contact guidance example"), offset columns (lattice :cols).
export const FILM_SLOT_PRESETS: FilmSlotPreset[] = [
  { label: '2 × 6 µm at 5 × 9 µm (mask 1, design 2)', width: 2, length: 6, pitchX: 5, pitchY: 9 },
  { label: '2 × 8 µm at 5 × 11 µm (mask 1, design 3)', width: 2, length: 8, pitchX: 5, pitchY: 11 },
];
