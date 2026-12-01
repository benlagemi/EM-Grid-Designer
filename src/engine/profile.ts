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
  /** Band at the wafer edge where no grid may be placed, µm. */
  edgeExclusion: number;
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
    filmFieldDiameter: Range;
    waferPitch: Range;
  };
}
