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
  /** Alignment mark windows on this wafer size. */
  markSites: MarkSite[];
  /**
   * 'walk-in': Ruby place_mark - start far outside and move in until a mark
   * feature would come within (grid footprint + featureGap) of a grid; grids
   * are never removed and the window is cut around them.
   * 'inside-usable': window as far out as possible inside the usable circle;
   * every grid whose footprint + gridGap touches the window is removed.
   */
  markPlacement: 'walk-in' | 'inside-usable';
}

export interface MarkSite {
  name: string;
  /** Direction from (0, yCenter), degrees counter-clockwise from +x. */
  angleDeg: number;
  /** Mirror the mark in x (Ruby sx = -1), so the fine marks face the centre. */
  mirror: boolean;
}

/** Alignment mark geometry, µm (Ruby MARK and FINE_MARK). */
export interface AlignmentMarkProfile {
  /** Side of the square mark window. */
  window: number;
  /** The window is cut this far around each grid footprint. */
  gridGap: number;
  /** No mark feature comes closer than this to a grid footprint ('walk-in'). */
  featureGap: number;
  /** 'walk-in' search start (distance from the centre) and steps. */
  searchFrom: number;
  searchSteps: number[];
  /** y of the ray origin for the mark sites. */
  yCenter: number;
  coarse: {
    bigLen: number;
    bigW: number;
    bigGap: number;
    bigY: number;
    smallLen: number;
    smallW: number;
    smallGap: number;
    smallY: number;
    plusLen: number;
    plusW: number;
  };
  fine: {
    enabled: boolean;
    box: number;
    boxGap: number;
    frameW: number;
    boxAt: [number, number];
    barW: number;
    barLen: number;
    zeroLen: number;
    pitchWafer: number;
    pitchMask: number;
    vernN: number;
    vxAt: [number, number];
    vyAt: [number, number];
  };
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
  /** Widest opening a foil is tested to span, µm; wider gives a warning (REVIEW: 200 µm). */
  maxFoilSpan: number;
  alignmentMarks: AlignmentMarkProfile;
  /** Institution name in each grid's rim: capital height incl. stroke, stroke width, clearance (µm). */
  institutionText: { height: number; strokeWidth: number; clearance: number };
  /** Layer labels in the frame (Ruby LABEL): capital height, line gap, margin, stroke width (µm). */
  plateLabels: { height: number; lineGap: number; margin: number; strokeWidth: number };
  /** Design ID dots in the rim (Ruby GRID_ID), used when a wafer holds more than one design. */
  designId: {
    dotDiameter: number;
    dotGap: number;
    /** Angles of the dot groups, degrees. */
    anglesDeg: number[];
    vertices: number;
  };
  waferField: {
    /** Band of removed layer 1 around the merged Voronoi cells of all grids (Ruby FIELD moat). */
    moat: number;
    /** Layer-2 frame: hull bounding box grown by this (Ruby FIELD pad). */
    framePad: number;
    /** Width of the layer-1 ring around the frame (Ruby FIELD ring). */
    ring: number;
    /** Layer-1 field opening size s: sized(-s).sized(s) removes slivers narrower than 2 s (Ruby FIELD anti_sliver). */
    antiSliver: number;
    /** White bridges to the 4 diagonal neighbours (Ruby BRIDGE width). Their length follows the grid spacing (struts.ts). */
    bridgeWidth: number;
    /** Bridges and spokes start this far inside each gold disc (Ruby spoke_start 1355 = 1504.5 - 149.5). Spokes give up beyond spokeMax from the grid centre (Ruby spoke_max). */
    strutDepth: number;
    spokeMax: number;
    /** Rays across the spoke width used to find where it leaves the red field, and the refinement step. */
    spokeProbeLines: number;
    spokeStep: number;
  };
  waferSizes: WaferSize[];
  supportedGridTypes: string[];
  supportedFilmTypes: string[];
  limits: {
    gridDiameter: Range;
    rimWidth: Range;
    squarePitch: Range;
    hexPitch: Range;
    meshBar: Range;
    /** Slot width of parallel bar grids (covers the catalog R100–R300). */
    slotWidth: Range;
    /** Radial grid: ring centre to ring centre. */
    ringSpacing: Range;
    /** Radial grid: solid hub radius. */
    hubRadius: Range;
    holeDiameter: Range;
    /** Side of square film holes. */
    holeSide: Range;
    holeSpacing: Range;
    /** Bare mesh: growth of the layer-1 window openings (negative = shrink). */
    openingOffset: Range;
    /** Elongated film holes: width, total length, and the x / y pitch. */
    filmSlotWidth: Range;
    filmSlotLength: Range;
    filmSlotPitch: Range;
    /** Hole-free centre of each mesh window (hexagon across flats or square side). */
    clearCenter: Range;
    /** Slot grid and hole grid: opening length, width or diameter. */
    gridOpening: Range;
    waferPitch: Range;
  };
}
