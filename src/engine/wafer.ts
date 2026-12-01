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

export interface Site {
  /** G001, G002, ... numbered top row first, left to right. */
  id: string;
  i: number;
  j: number;
  x: number;
  y: number;
}

export interface WaferLayout {
  waferDiameter: number;
  /** Usable-area outline, if the profile defines one for this wafer size. */
  usableOutline: Pt[] | null;
  /** Wafer radius minus the profile's edge exclusion (used when there is no outline). */
  usableRadius: number;
  placementRule: 'centre-in-outline' | 'footprint-in-radius';
  /** Row spacing of the lattice. */
  rowPitch: number;
  sites: Site[];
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

  const sites: Site[] = [];
  const nJ = Math.ceil(reach / PY) + 1;
  const nI = Math.ceil(reach / P) + 1;
  for (let j = -nJ; j <= nJ; j++) {
    for (let i = -nI; i <= nI; i++) {
      const x = i * P + (Math.abs(j) % 2 === 1 ? P / 2 : 0);
      const y = j * PY;
      if (accept(x, y)) sites.push({ id: '', i, j, x, y });
    }
  }
  // Ruby: sort_by [-y.round(3), x]
  sites.sort((a, b) => Math.round(b.y * 1000) - Math.round(a.y * 1000) || a.x - b.x);
  sites.forEach((s, k) => (s.id = `G${String(k + 1).padStart(3, '0')}`));
  return {
    waferDiameter: size.diameter,
    usableOutline: outline,
    usableRadius,
    placementRule: outline ? 'centre-in-outline' : 'footprint-in-radius',
    rowPitch: PY,
    sites,
  };
}
