// Grid placement on the wafer: a hexagonal lattice (horizontal rows, odd rows
// shifted by half a pitch), as in the Ruby scripts' site_xy. Only grids whose
// whole footprint lies inside the usable radius are placed.
import type { DesignSpec } from './spec.ts';
import { gridFootprintDiameter } from './spec.ts';
import type { ProcessProfile } from './profile.ts';
import { SQRT3 } from './geometry/polygon.ts';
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
  /** Wafer radius minus the profile's edge exclusion. */
  usableRadius: number;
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
  const footR = gridFootprintDiameter(spec) / 2;

  const sites: Site[] = [];
  const nJ = Math.ceil(usableRadius / PY) + 1;
  const nI = Math.ceil(usableRadius / P) + 1;
  for (let j = -nJ; j <= nJ; j++) {
    for (let i = -nI; i <= nI; i++) {
      const x = i * P + (Math.abs(j) % 2 === 1 ? P / 2 : 0);
      const y = j * PY;
      if (Math.hypot(x, y) + footR <= usableRadius) sites.push({ id: '', i, j, x, y });
    }
  }
  sites.sort((a, b) => b.y - a.y || a.x - b.x);
  sites.forEach((s, k) => (s.id = `G${String(k + 1).padStart(3, '0')}`));
  return { waferDiameter: size.diameter, usableRadius, rowPitch: PY, sites };
}
