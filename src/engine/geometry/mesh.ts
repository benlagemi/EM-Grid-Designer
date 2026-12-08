// Layer 2 mesh, built WITHOUT polygon booleans (decision 1 in CLAUDE.md).
//
// The Ruby scripts draw "disc minus windows". We draw the same material as a
// union of simple, overlapping shapes:
//
//   * The plane is tiled by lattice cells (square, or flat-topped hexagon). Each
//     cell = its window (the cell scaled by s = window/pitch) + half of each bar.
//   * A window is KEPT when it lies completely inside the mesh radius
//     (|c| + s·R_circ <= IN_R, the Ruby rule). Otherwise its cell is FILLED
//     with material, which reproduces "a window cut by the edge is solid".
//   * Between two neighbouring cells sits one BAR: the 6-point shape between the
//     two facing window edges, reaching out to the two cell corners (junctions).
//     The bars of all cell pairs tile the material between windows exactly.
//     Each bar's junction points are pushed JUNCTION_OVERLAP outwards along its
//     edge so neighbouring bars overlap and 1 nm rounding can't open hairlines.
//   * There are only 2 (square) or 3 (hex) bar orientations; each is one cell,
//     placed with arrays along the lattice columns.
//   * Anything reaching past the middle of the rim is clipped (exact convex
//     clip) to a circle there; the rim covers the rest, so no slivers appear.
import type { Boundary, Cell, CellArray, CellRef, Pt } from '../types.ts';
import { emptyCell } from '../types.ts';
import type { HexMesh, SquareMesh } from '../spec.ts';
import { snapUm } from '../units.ts';
import { SQRT3, circle, clipConvex, maxRadius, scale, signedArea, translate } from './polygon.ts';

/** How far each bar's junction points are pushed into its neighbours, µm. */
export const JUNCTION_OVERLAP = 0.01;
/** Vertex count of the clip circle in the middle of the rim. */
const CLIP_VERTICES = 512;

interface Direction {
  /** Ideal displacement from a cell centre to this neighbour. */
  d: Pt;
  neighbour: (i: number, j: number) => [number, number];
}

export interface MeshLattice {
  /** Centre distance between nearest neighbours (= window + bar). */
  pitch: number;
  /** Window scale relative to the cell. */
  s: number;
  /** Cell polygon around the origin, counter-clockwise. */
  cellPoly: Pt[];
  /** Circumradius of the cell polygon. */
  circumR: number;
  /** Ideal centre (used for the keep/fill decision, same as the Ruby scripts). */
  idealCenter: (i: number, j: number) => Pt;
  /** Centre snapped to the 1 nm lattice (used for placement). */
  center: (i: number, j: number) => Pt;
  /** Step between (i, j) and (i, j + 1). */
  columnStep: Pt;
  /** Step between neighbouring columns (only used as the unused AREF axis). */
  rowStep: Pt;
  /** Forward neighbour directions; every cell pair appears exactly once. */
  directions: Direction[];
  iRange: number;
  jRange: number;
}

const isOdd = (n: number) => Math.abs(n) % 2 === 1;

export function meshLattice(mesh: SquareMesh | HexMesh, reach: number): MeshLattice {
  if (mesh.type === 'square') {
    const p = mesh.pitch;
    const ps = snapUm(p);
    const h = p / 2;
    const n = Math.ceil(reach / p) + 1;
    return {
      pitch: p,
      s: (p - mesh.bar) / p,
      cellPoly: [[-h, -h], [h, -h], [h, h], [-h, h]],
      circumR: h * Math.SQRT2,
      idealCenter: (i, j) => [i * p, j * p],
      center: (i, j) => [i * ps, j * ps],
      columnStep: [0, ps],
      rowStep: [ps, 0],
      directions: [
        { d: [p, 0], neighbour: (i, j) => [i + 1, j] },
        { d: [0, p], neighbour: (i, j) => [i, j + 1] },
      ],
      iRange: n,
      jRange: n,
    };
  }
  // Flat-topped hexagonal windows on a honeycomb: columns pitch_w apart, odd
  // columns shifted up by half a pitch (Ruby: pitch_h = window + bar = our pitch,
  // pitch_w = pitch_h·√3/2, cy = j·pitch_h + (odd i ? pitch_h/2 : 0)).
  const ph = mesh.pitch;
  const pw = (ph * SQRT3) / 2;
  const phs = 2 * snapUm(ph / 2); // even number of nm, so half a pitch is exact too
  const pws = snapUm(pw);
  const R = ph / SQRT3;
  const cellPoly: Pt[] = [];
  for (let k = 0; k < 6; k++) cellPoly.push([R * Math.cos((k * Math.PI) / 3), R * Math.sin((k * Math.PI) / 3)]);
  return {
    pitch: ph,
    s: (ph - mesh.bar) / ph,
    cellPoly,
    circumR: R,
    idealCenter: (i, j) => [i * pw, j * ph + (isOdd(i) ? ph / 2 : 0)],
    center: (i, j) => [i * pws, j * phs + (isOdd(i) ? phs / 2 : 0)],
    columnStep: [0, phs],
    rowStep: [pws, 0],
    directions: [
      { d: [0, ph], neighbour: (i, j) => [i, j + 1] },
      { d: [pw, ph / 2], neighbour: (i, j) => (isOdd(i) ? [i + 1, j + 1] : [i + 1, j]) },
      { d: [pw, -ph / 2], neighbour: (i, j) => (isOdd(i) ? [i + 1, j] : [i + 1, j - 1]) },
    ],
    iRange: Math.ceil(reach / pw) + 1,
    jRange: Math.ceil(reach / ph) + 1,
  };
}

/**
 * The bar between the cell at the origin and its neighbour at `d`:
 * [A window corner, junction, B window corner, B window corner, junction, A window corner].
 */
export function barPolygon(lat: MeshLattice, d: Pt, overlap = JUNCTION_OVERLAP): Pt[] {
  const poly = lat.cellPoly;
  let best = -1;
  let bestDist = Infinity;
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k];
    const b = poly[(k + 1) % poly.length];
    const dist = Math.hypot((a[0] + b[0]) / 2 - d[0] / 2, (a[1] + b[1]) / 2 - d[1] / 2);
    if (dist < bestDist) {
      bestDist = dist;
      best = k;
    }
  }
  const c1 = poly[best];
  const c2 = poly[(best + 1) % poly.length];
  const s = lat.s;
  const mx = (c1[0] + c2[0]) / 2;
  const my = (c1[1] + c2[1]) / 2;
  const push = (c: Pt): Pt => {
    const ux = c[0] - mx;
    const uy = c[1] - my;
    const l = Math.hypot(ux, uy);
    return [c[0] + (overlap * ux) / l, c[1] + (overlap * uy) / l];
  };
  const pts: Pt[] = [
    [s * c1[0], s * c1[1]],
    push(c1),
    [d[0] + s * (c1[0] - d[0]), d[1] + s * (c1[1] - d[1])],
    [d[0] + s * (c2[0] - d[0]), d[1] + s * (c2[1] - d[1])],
    push(c2),
    [s * c2[0], s * c2[1]],
  ];
  return signedArea(pts) < 0 ? pts.reverse() : pts;
}

export interface MeshBuild {
  /** Cells to add to the library (bar cells, fill cell, window cell for previews). */
  cells: Cell[];
  /** Content to put into the grid cell. */
  boundaries: Boundary[];
  refs: CellRef[];
  arrays: CellArray[];
  /** Window polygon around the origin. */
  windowPoly: Pt[];
  /** Centres (as placed) of the kept windows. */
  windowCenters: Pt[];
  windowArea: number;
  /** Every open window/slot as a polygon in grid coordinates. */
  windowPolys: Pt[][];
  /** Total open area of the kept windows/slots. */
  openArea: number;
}

export interface MeshOptions {
  /** Mesh radius: windows must lie completely inside it (IN_R). */
  meshRadius: number;
  /** Shapes are clipped to this radius (inside the rim). */
  clipRadius: number;
  /** Cell-name prefix. */
  prefix: string;
  /**
   * Bare mesh: draw a layer-1 opening over every kept window, grown (positive)
   * or shrunk (negative) by this many µm and clipped at the mesh radius, so
   * there is never layer 1 under the rim. Undefined = no openings.
   */
  openingOffset?: number;
}

export function buildMesh(mesh: SquareMesh | HexMesh, opt: MeshOptions): MeshBuild {
  const { meshRadius: IN_R, clipRadius, prefix } = opt;
  const lat = meshLattice(mesh, IN_R + 2 * mesh.pitch);
  const R = lat.circumR;
  const windowPoly = scale(lat.cellPoly, lat.s);
  const clipPoly = circle(0, 0, clipRadius, CLIP_VERTICES);

  // State of every lattice cell: 'keep' (window drawn as a hole in the
  // material), 'fill' (cell is solid) or undefined (outside, irrelevant).
  const state = new Map<string, 'keep' | 'fill'>();
  const key = (i: number, j: number) => `${i},${j}`;
  const windowCenters: Pt[] = [];
  for (let i = -lat.iRange; i <= lat.iRange; i++) {
    for (let j = -lat.jRange; j <= lat.jRange; j++) {
      const [x, y] = lat.idealCenter(i, j);
      const r = Math.hypot(x, y);
      if (r + lat.s * R <= IN_R) {
        state.set(key(i, j), 'keep');
        windowCenters.push(lat.center(i, j));
      } else if (r - R < IN_R) {
        state.set(key(i, j), 'fill');
      }
    }
  }

  const cells: Cell[] = [];
  const boundaries: Boundary[] = [];
  const refs: CellRef[] = [];
  const arrays: CellArray[] = [];

  // Place `shape` (defined around the origin) at every centre where include()
  // says so: unclipped ones as column arrays of `cellName`, clipped ones flat.
  const place = (
    cellName: string,
    shape: Pt[],
    include: (i: number, j: number) => boolean,
    layer: 'mesh' | 'holes' = 'mesh',
    limitR = clipRadius,
    limitPoly = clipPoly,
  ) => {
    const shapeR = maxRadius(shape);
    for (let i = -lat.iRange; i <= lat.iRange; i++) {
      let runStart: number | null = null;
      let runLen = 0;
      const flush = () => {
        if (runStart === null) return;
        const origin = lat.center(i, runStart);
        if (runLen === 1) refs.push({ cell: cellName, at: origin });
        else arrays.push({ cell: cellName, origin, cols: runLen, rows: 1, colStep: lat.columnStep, rowStep: lat.rowStep });
        runStart = null;
        runLen = 0;
      };
      for (let j = -lat.jRange; j <= lat.jRange; j++) {
        if (!include(i, j)) {
          flush();
          continue;
        }
        const [cx, cy] = lat.center(i, j);
        if (Math.hypot(cx, cy) + shapeR <= limitR) {
          if (runStart === null) runStart = j;
          runLen++;
        } else {
          flush();
          const clipped = clipConvex(translate(shape, cx, cy), limitPoly);
          if (clipped.length) boundaries.push({ layer, pts: clipped });
        }
      }
      flush();
    }
  };

  lat.directions.forEach((dir, k) => {
    const name = `${prefix}BAR${k}`;
    const bar = barPolygon(lat, dir.d);
    cells.push({ ...emptyCell(name), boundaries: [{ layer: 'mesh', pts: bar }] });
    place(name, bar, (i, j) => state.has(key(i, j)) || state.has(key(...dir.neighbour(i, j))));
  });

  const fillName = `${prefix}FILL`;
  cells.push({ ...emptyCell(fillName), boundaries: [{ layer: 'mesh', pts: lat.cellPoly }] });
  place(fillName, lat.cellPoly, (i, j) => state.get(key(i, j)) === 'fill');

  if (opt.openingOffset !== undefined) {
    // Windows are regular polygons: growing them by d is a scaling about the
    // centre with the inradius going from window/2 to window/2 + d.
    const inradius = (mesh.pitch - mesh.bar) / 2;
    const opening = scale(windowPoly, (inradius + opt.openingOffset) / inradius);
    const openName = `${prefix}OPEN`;
    cells.push({ ...emptyCell(openName), boundaries: [{ layer: 'holes', pts: opening }] });
    // Inscribed polygon: the clipped openings never pass the mesh radius.
    place(openName, opening, (i, j) => state.get(key(i, j)) === 'keep', 'holes', IN_R, circle(0, 0, IN_R, CLIP_VERTICES));
  }

  return {
    cells,
    boundaries,
    refs,
    arrays,
    windowPoly,
    windowCenters,
    windowArea: Math.abs(signedArea(windowPoly)),
    windowPolys: windowCenters.map(([x, y]) => translate(windowPoly, x, y)),
    openArea: windowCenters.length * Math.abs(signedArea(windowPoly)),
  };
}
