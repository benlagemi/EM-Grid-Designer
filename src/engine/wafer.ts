// Grid placement on the wafer: a hexagonal lattice (horizontal rows, odd rows
// shifted by half a pitch), as in the Ruby scripts' site_xy.
//
// Which lattice sites get a grid:
//   * wafer size WITH a usableOutline in the process profile (4" = the Ruby
//     scripts' WAFER_PTS): the grid's CENTRE must lie inside the outline, the
//     Ruby rule, which gives the real mask's 596 grids;
//   * otherwise: the grid's whole footprint must lie inside the wafer radius
//     minus the profile's edge exclusion.
import type { DesignSpec } from './spec.ts';
import { gridFootprintDiameter } from './spec.ts';
import type { ProcessProfile } from './profile.ts';
import type { Pt } from './types.ts';
import { SQRT3, pointInPolygon } from './geometry/polygon.ts';
import { snapUm } from './units.ts';
import type { PlacedMark } from './marks.ts';
import { gridTouchesWindow, placeMarkInside, placeMarkWalkIn } from './marks.ts';
import type { WaferField } from './field/hull.ts';
import { waferField } from './field/hull.ts';

export interface Site {
  /** G001, G002, ... numbered top row first, left to right. */
  id: string;
  i: number;
  j: number;
  x: number;
  y: number;
  /** Index into spec.designs (sector). */
  design: number;
}

/**
 * Sector start angles (degrees) per number of designs (Ruby sector_start).
 * Sector k covers [start_k, start_k + 360/n) seen from the sector centre.
 */
export const SECTOR_STARTS: Record<number, number[]> = {
  1: [0],
  // REVIEW: two sectors = left/right halves, split by a vertical line.
  2: [90, 270],
  // Ruby mask scripts: D1 330°, D2 90°, D3 210°.
  3: [330, 90, 210],
};

export interface Sectors {
  /** Centre of the sector lines (Ruby SECTOR_CENTER = (-P/6, RC_HALF)): off every grid row. */
  centre: Pt;
  starts: number[];
  /** Grids per design. */
  counts: number[];
  /** Closest grid centre to a sector line (Ruby check: must not be tiny). */
  lineGap: number;
}

export interface WaferLayout {
  waferDiameter: number;
  /** Usable-area outline, if the profile defines one for this wafer size. */
  usableOutline: Pt[] | null;
  /** Wafer radius minus the profile's edge exclusion (used when there is no outline). */
  usableRadius: number;
  placementRule: 'centre-in-outline' | 'footprint-in-radius';
  /** Row spacing of the lattice (3 x rcHalf). */
  rowPitch: number;
  /** Grid lattice pitch P and half the Voronoi circumradius (snapped). */
  pitch: number;
  rcHalf: number;
  sites: Site[];
  /** Radius of one grid's footprint (gold disc or hole field). */
  gridFootprintR: number;
  marks: PlacedMark[];
  /** Grids left out because they touched an alignment window. */
  removedForMarks: number;
  /** Merged Voronoi cells (hull) and moat around the grids. */
  field: WaferField;
  sectors: Sectors;
}

export function waferLayout(spec: DesignSpec, profile: ProcessProfile): WaferLayout {
  const size = profile.waferSizes.find((s) => s.id === spec.wafer.size);
  if (!size) throw new Error(`unknown wafer size "${spec.wafer.size}"`);
  const P = spec.wafer.pitch;
  // Ruby: RC_HALF snapped to 1 nm and PY = 3·RC_HALF, so Voronoi hexagon
  // vertices of neighbouring grids land exactly on the database grid.
  const rcHalf = snapUm(P / SQRT3 / 2);
  const PY = 3 * rcHalf;
  const usableRadius = size.diameter / 2 - profile.edgeExclusion;
  const footR = gridFootprintDiameter(spec, profile) / 2;
  const outline = size.usableOutline && size.usableOutline.length >= 3 ? (size.usableOutline as Pt[]) : null;

  const accept = outline
    ? (x: number, y: number) => pointInPolygon(x, y, outline)
    : (x: number, y: number) => Math.hypot(x, y) + footR <= usableRadius;
  const reach = outline ? Math.max(...outline.map(([x, y]) => Math.hypot(x, y))) : usableRadius;

  let sites: Site[] = [];
  const nJ = Math.ceil(reach / PY) + 1;
  const nI = Math.ceil(reach / P) + 1;
  for (let j = -nJ; j <= nJ; j++) {
    for (let i = -nI; i <= nI; i++) {
      const x = i * P + (Math.abs(j) % 2 === 1 ? P / 2 : 0);
      const y = j * PY;
      if (accept(x, y)) sites.push({ id: '', i, j, x, y, design: 0 });
    }
  }

  // Alignment mark windows.
  const mp = profile.alignmentMarks;
  let marks: PlacedMark[];
  let removedForMarks = 0;
  if (size.markPlacement === 'walk-in') {
    const centres = sites.map((s) => [s.x, s.y] as const);
    marks = size.markSites.map((site) => placeMarkWalkIn(mp, site, centres, footR));
  } else {
    marks = size.markSites.map((site) => placeMarkInside(mp, site, usableRadius));
    const before = sites.length;
    sites = sites.filter((s) => !marks.some((m) => gridTouchesWindow(s.x, s.y, footR, mp.gridGap, m.window)));
    removedForMarks = before - sites.length;
  }

  // Ruby: sort_by [-y.round(3), x]
  sites.sort((a, b) => Math.round(b.y * 1000) - Math.round(a.y * 1000) || a.x - b.x);
  sites.forEach((s, k) => (s.id = `G${String(k + 1).padStart(3, '0')}`));

  // Sectors (Ruby design_for and the sector-line check).
  const n = spec.designs.length;
  const starts = SECTOR_STARTS[n];
  if (!starts) throw new Error(`unsupported number of designs: ${n}`);
  const centre: Pt = [-P / 6, rcHalf];
  const span = 360 / n;
  for (const s of sites) {
    const ang = ((((Math.atan2(s.y - centre[1], s.x - centre[0]) * 180) / Math.PI) % 360) + 360) % 360;
    s.design = n === 1 ? 0 : starts.findIndex((st) => (((ang - st) % 360) + 360) % 360 < span);
  }
  let lineGap = Infinity;
  if (n > 1) {
    for (const st of starts) {
      const a = (st * Math.PI) / 180;
      const ux = Math.cos(a);
      const uy = Math.sin(a);
      for (const s of sites) {
        const rx = s.x - centre[0];
        const ry = s.y - centre[1];
        const d = rx * ux + ry * uy > 0 ? Math.abs(rx * uy - ry * ux) : Math.hypot(rx, ry);
        lineGap = Math.min(lineGap, d);
      }
    }
  }
  const counts = starts.map((_, k) => sites.filter((s) => s.design === k).length);

  return {
    waferDiameter: size.diameter,
    usableOutline: outline,
    usableRadius,
    placementRule: outline ? 'centre-in-outline' : 'footprint-in-radius',
    rowPitch: PY,
    pitch: P,
    rcHalf,
    sites,
    gridFootprintR: footR,
    marks,
    removedForMarks,
    field: waferField(
      sites.map((s) => [s.x, s.y] as const),
      { pitch: P, rcHalf },
      profile.waferField.moat,
    ),
    sectors: { centre, starts, counts, lineGap },
  };
}
