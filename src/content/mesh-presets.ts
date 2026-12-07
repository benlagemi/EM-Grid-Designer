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
