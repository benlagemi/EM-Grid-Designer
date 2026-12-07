// Wafer-level layers around the grids (Ruby mask scripts, step 5):
//
//   layer 1 (removed): field - grid hole fields - bridges - spokes - mark windows
//   layer 2 (gold):    frame box - field - mark windows   (windows are drawn by the marks)
//
// field = hull hexagons + moat pieces (see hull.ts). Everything is decomposed
// with the slab method (geometry/slab.ts), so no boolean library is needed.
// A grid's hexagon piece that only touches its own hole field and bridges is
// identical (relative to the grid) for every grid with the same set of
// bridges, so it is defined once per bridge pattern and placed per grid.
import type { Cell, CellRef, Pt } from '../types.ts';
import { emptyCell } from '../types.ts';
import type { AlignmentMarkProfile } from '../profile.ts';
import type { PlacedMark } from '../marks.ts';
import { keepOutPolygon } from '../marks.ts';
import type { WaferLayout } from '../wafer.ts';
import { circle, translate } from '../geometry/polygon.ts';
import { DISC_VERTICES } from '../geometry/rim.ts';
import type { Region } from '../geometry/slab.ts';
import { bbox, boxesOverlap, decompose } from '../geometry/slab.ts';
import { rectPoly } from '../geometry/decompose.ts';

import type { StrutShape as Strut } from './struts.ts';

export interface FieldLayersInput {
  wafer: WaferLayout;
  marks: AlignmentMarkProfile;
  framePad: number;
  struts: Strut[];
  prefix: string;
}

export interface FieldLayers {
  cells: Cell[];
  refs: CellRef[];
}

type Box = [number, number, number, number];

export function buildFieldLayers(inp: FieldLayersInput): FieldLayers {
  const { wafer, marks, framePad, struts, prefix } = inp;
  const f = wafer.field;
  const footR = wafer.gridFootprintR;
  const sites = wafer.sites.map((s) => [s.x, s.y] as Pt);
  const discLocal = circle(0, 0, footR, DISC_VERTICES);

  // Mark windows as regions: square minus keep-out around nearby grids.
  const windows = wafer.marks.map((m) => windowRegion(m, sites, footR, marks));
  const strutBoxes = struts.map((s) => bbox(s.pts));
  const discBoxes: Box[] = sites.map(([x, y]) => [x - footR, y - footR, x + footR, y + footR]);

  const obstaclesFor = (b: Box): Region[] => {
    const obs: Region[] = [];
    sites.forEach(([x, y], k) => {
      if (boxesOverlap(discBoxes[k], b)) obs.push({ poly: translate(discLocal, x, y) });
    });
    struts.forEach((s, k) => {
      if (boxesOverlap(strutBoxes[k], b)) obs.push({ poly: s.pts });
    });
    for (const w of windows) if (boxesOverlap(w.box, b)) obs.push(w.region);
    return obs;
  };

  const cells: Cell[] = [];
  const refs: CellRef[] = [];
  const flat = emptyCell(`${prefix}FIELD`);
  const shared = new Map<string, string>();

  f.hexes.forEach((hex, k) => {
    const b = bbox(hex) as Box;
    const [cx, cy] = sites[k];
    // Anything other than the grid's own disc and its own bridges touching the hexagon?
    const foreignStruts = struts.some(
      (s, j) => boxesOverlap(strutBoxes[j], b) && !(s.kind === 'bridge' && s.sites.includes(k)),
    );
    // (Other grids' hole fields never reach into this hexagon: the spec requires
    // pitch >= footprint diameter, and the hexagon's inradius is pitch / 2.)
    const window = windows.some((w) => boxesOverlap(w.box, b));
    if (!foreignStruts && !window) {
      // Reusable: own disc + own bridges, relative to the grid centre.
      const own = struts.filter((s) => s.kind === 'bridge' && s.sites.includes(k));
      // Which diagonal neighbours this grid is bridged to (quadrant of the bridge centre).
      const pattern = own
        .map((s) => {
          const mx = s.pts.reduce((a, p) => a + p[0], 0) / 4 - cx;
          const my = s.pts.reduce((a, p) => a + p[1], 0) / 4 - cy;
          return my > 0 ? (mx > 0 ? 'A' : 'B') : mx < 0 ? 'C' : 'D';
        })
        .sort()
        .join('');
      let name = shared.get(pattern);
      if (!name) {
        name = `${prefix}FIELD_B${pattern || 'X'}`;
        shared.set(pattern, name);
        const local: Region = {
          diff: [
            { poly: translate(hex, -cx, -cy) },
            { union: [{ poly: discLocal }, ...own.map((s) => ({ poly: translate(s.pts, -cx, -cy) }))] },
          ],
        };
        cells.push({ ...emptyCell(name), boundaries: decompose(local).map((pts) => ({ layer: 'holes' as const, pts })) });
      }
      refs.push({ cell: name, at: [cx, cy] });
    } else {
      const region: Region = { diff: [{ poly: hex }, { union: obstaclesFor(b) }] };
      for (const pts of decompose(region)) flat.boundaries.push({ layer: 'holes', pts });
    }
  });

  // Moat pieces (edge rectangles overlap at concave corners): each piece minus
  // the obstacles and minus the earlier pieces it touches, so the output is
  // disjoint while every decomposition stays local and fast.
  const moatBoxes = f.moat.map((p) => bbox(p) as Box);
  f.moat.forEach((piece, k) => {
    const b = moatBoxes[k];
    const earlier: Region[] = [];
    for (let j = 0; j < k; j++) if (boxesOverlap(moatBoxes[j], b)) earlier.push({ poly: f.moat[j] });
    const obs = [...obstaclesFor(b), ...earlier];
    const region: Region = obs.length ? { diff: [{ poly: piece }, { union: obs }] } : { poly: piece };
    for (const pts of decompose(region)) flat.boundaries.push({ layer: 'holes', pts });
  });

  // Layer 2 frame: hull bounding box + pad, minus field, minus window squares.
  const hb = bbox(f.outline.flat());
  const frameBox: Box = [hb[0] - framePad, hb[1] - framePad, hb[2] + framePad, hb[3] + framePad];
  const frame = emptyCell(`${prefix}FRAME`);
  const frameRegion: Region = {
    diff: [
      { poly: rectPoly(frameBox) },
      { union: [...f.hexes.map((p) => ({ poly: p })), ...f.moat.map((p) => ({ poly: p })), ...wafer.marks.map((m) => ({ poly: rectPoly(m.window) }))] },
    ],
  };
  for (const pts of decompose(frameRegion)) frame.boundaries.push({ layer: 'mesh', pts });

  cells.push(flat, frame);
  refs.push({ cell: flat.name, at: [0, 0] }, { cell: frame.name, at: [0, 0] });
  return { cells, refs };
}

function windowRegion(m: PlacedMark, sites: Pt[], footR: number, p: AlignmentMarkProfile): { region: Region; box: Box } {
  const keep = sites
    .filter(([x, y]) => {
      const dx = Math.max(m.window[0] - x, 0, x - m.window[2]);
      const dy = Math.max(m.window[1] - y, 0, y - m.window[3]);
      return Math.hypot(dx, dy) < footR + p.gridGap + 1;
    })
    .map(([x, y]) => ({ poly: keepOutPolygon(x, y, footR, p.gridGap) }) as Region);
  const square: Region = { poly: rectPoly(m.window) };
  return { region: keep.length ? { diff: [square, { union: keep }] } : square, box: m.window };
}
