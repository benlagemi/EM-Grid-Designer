// Hierarchical layout model shared by the GDS writer, the preview and the checks.
// All coordinates are in micrometres (floats). The GDS writer rounds them to the
// 1 nm database unit.

export type Pt = readonly [number, number];

/** Layer 1 = film holes, layer 2 = mesh material (same numbers as the Ruby scripts). */
export type LayerKey = 'holes' | 'mesh';

export const GDS_LAYERS: Record<LayerKey, { layer: number; datatype: number }> = {
  holes: { layer: 1, datatype: 0 },
  mesh: { layer: 2, datatype: 0 },
};

/** A closed polygon; the last point is NOT repeated. */
export interface Boundary {
  layer: LayerKey;
  pts: Pt[];
}

/** Single placement of a cell (GDS SREF), no rotation or mirroring. */
export interface CellRef {
  cell: string;
  at: Pt;
}

/**
 * Regular array of a cell (GDS AREF): instance (c, r) sits at
 * origin + c * colStep + r * rowStep, for c < cols, r < rows.
 */
export interface CellArray {
  cell: string;
  origin: Pt;
  cols: number;
  rows: number;
  colStep: Pt;
  rowStep: Pt;
}

export interface Cell {
  name: string;
  boundaries: Boundary[];
  refs: CellRef[];
  arrays: CellArray[];
}

export interface Library {
  name: string;
  /** Children before parents. */
  cells: Cell[];
  top: string;
}

export function emptyCell(name: string): Cell {
  return { name, boundaries: [], refs: [], arrays: [] };
}
