// Fabrication limits. The values live in src/config/process-profile.json and are
// passed into the engine, so the engine never hard-codes process numbers.

export interface Range {
  min: number;
  max: number;
}

export interface WaferSize {
  id: string;
  label: string;
  /** Wafer diameter, µm. */
  diameter: number;
  /**
   * Optional usable-area outline (µm, wafer centre at 0,0). When present, a
   * grid is placed when its CENTRE lies inside this outline (the Ruby
   * scripts' rule) and the edge exclusion is not applied on top. Without it,
   * a grid's whole footprint must lie inside diameter/2 - edgeExclusion.
   */
  usableOutline?: [number, number][];
  /** Where the outline comes from. */
  outlineSource?: string;
}

export interface ProcessProfile {
  id: string;
  name: string;
  /** True while the numbers are placeholders; the UI must show "provisional". */
  provisional: boolean;
  /** Smallest drawable feature, µm. */
  minFeature: number;
  /** Smallest gap between features, µm. */
  minSpacing: number;
  /** Band at the wafer edge where no grid may be placed, µm (wafers without an outline). */
  edgeExclusion: number;
  /**
   * How far the film holes extend beyond the gold disc edge (radial, µm), so
   * they still reach the rim when layer 1 and layer 2 are misaligned.
   */
  holeFieldMargin: number;
  waferSizes: WaferSize[];
  supportedGridTypes: string[];
  supportedFilmTypes: string[];
  limits: {
    gridDiameter: Range;
    rimWidth: Range;
    squarePitch: Range;
    hexWindow: Range;
    meshBar: Range;
    holeDiameter: Range;
    holeSpacing: Range;
    waferPitch: Range;
  };
}
