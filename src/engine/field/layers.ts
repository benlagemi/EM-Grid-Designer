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
import { circle, pointInPolygon, translate } from '../geometry/polygon.ts';
import { textAt } from '../text/text.ts';
import { antiSliver } from './antisliver.ts';
import type { AntiSliverResult, Shape } from './antisliver.ts';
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
  /** Layer-1 ring around the frame (width, µm), or 0 for none. */
  ring: number;
  /** Layer labels (null = none): line 1 on layer 1, line 2 cut out of layer 2. */
  labels: { layer1: string; layer2: string; height: number; lineGap: number; margin: number; strokeWidth: number } | null;
  /** Anti-sliver size s (Ruby FIELD anti_sliver; the layer-1 field gets sized(-s).sized(s)), and the limits for the leftovers report. */
  antiSliver: { s: number; minFeature: number; minSpacing: number };
}

export interface FieldLayers {
  cells: Cell[];
  refs: CellRef[];
  /** Frame box (layer-2 plate area inside the ring). */
  frameBox: [number, number, number, number];
  /** Ink boxes of the two label lines (empty without labels). */
  labelBoxes: [number, number, number, number][];
  /** Capital boxes (baseline to cap height) of the two label lines. */
  labelCapBoxes: [number, number, number, number][];
  /** Why the labels do not fit, or null. */
  labelIssue: string | null;
  /** Result of the anti-sliver step on the layer-1 field. */
  slivers: AntiSliverResult;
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

  // Anti-sliver (Ruby: l1_field.sized(-s).sized(s)): small convex cuts at
  // acute corners and across thin bands, subtracted like the other obstacles.
  const shapes: Shape[] = [
    ...f.fieldOutline.map((pts) => ({ pts, kind: 'outline' as const })),
    ...sites.map(([x, y]) => ({ pts: translate(discLocal, x, y), kind: 'obstacle' as const })),
    ...struts.map((s) => ({ pts: s.pts, kind: 'obstacle' as const })),
  ];
  wafer.marks.forEach((m, k) => {
    shapes.push({ pts: rectPoly(m.window), kind: 'window', group: k });
    for (const [x, y] of sites) {
      const dx = Math.max(m.window[0] - x, 0, x - m.window[2]);
      const dy = Math.max(m.window[1] - y, 0, y - m.window[3]);
      if (Math.hypot(dx, dy) < footR + marks.gridGap + 1) shapes.push({ pts: keepOutPolygon(x, y, footR, marks.gridGap), kind: 'keepout', group: k });
    }
  });
  const slivers = antiSliver({ shapes, ...inp.antiSliver });
  const cutBoxes = slivers.cuts.map((c) => bbox(c) as Box);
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
    slivers.cuts.forEach((c, k) => {
      if (boxesOverlap(cutBoxes[k], b)) obs.push({ poly: c });
    });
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
    const cut = cutBoxes.some((c) => boxesOverlap(c, b));
    if (!foreignStruts && !window && !cut) {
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

  // Layer-1 ring around the frame (Ruby ring_reg = grown box - frame box).
  if (inp.ring > 0) {
    const [x0, y0, x1, y1] = frameBox;
    const r = inp.ring;
    for (const b of [
      [x0 - r, y1, x1 + r, y1 + r],
      [x0 - r, y0 - r, x1 + r, y0],
      [x0 - r, y0, x0, y1],
      [x1, y0, x1 + r, y1],
    ] as Box[]) {
      flat.boundaries.push({ layer: 'holes', pts: rectPoly(b) });
    }
  }

  // Layer labels (Ruby LABEL): bottom-left corner inside the frame, the
  // layer-1 line on top, the layer-2 line (cut out of the frame) below it.
  const labelBoxes: Box[] = [];
  const labelCapBoxes: Box[] = [];
  let whiteText: Pt[][] = [];
  let labelIssue: string | null = null;
  const labelCell = emptyCell(`${prefix}LABEL`);
  if (inp.labels) {
    const L = inp.labels;
    const lx = frameBox[0] + L.margin;
    const yTop = frameBox[1] + L.margin + (L.height + L.lineGap);
    const red = textAt(L.layer1, L.height, L.strokeWidth, lx, yTop);
    const white = textAt(L.layer2, L.height, L.strokeWidth, lx, yTop - (L.height + L.lineGap));
    for (const pts of red.polys) labelCell.boundaries.push({ layer: 'holes', pts });
    whiteText = white.polys;
    labelBoxes.push(red.box, white.box);
    labelCapBoxes.push(red.capBox, white.capBox);
    // Ruby check: the label block must keep `margin` from the field and the windows.
    const block: Box = [
      Math.min(red.box[0], white.box[0]) - L.margin,
      Math.min(red.box[1], white.box[1]) - L.margin,
      Math.max(red.box[2], white.box[2]) + L.margin,
      Math.max(red.box[3], white.box[3]) + L.margin,
    ];
    const hitsField = f.fieldOutline.some((poly) => polygonTouchesBox(poly, block));
    const hitsWindow = wafer.marks.some((m) => boxesOverlap(m.window, block));
    if (block[2] > frameBox[2]) labelIssue = 'the labels are longer than the frame; shorten them';
    else if (hitsField || hitsWindow) labelIssue = 'the labels reach the grid field or an alignment window; shorten them';
  }

  const frame = emptyCell(`${prefix}FRAME`);
  const frameRegion: Region = {
    diff: [
      { poly: rectPoly(frameBox) },
      {
        union: [
          ...f.hexes.map((p) => ({ poly: p })),
          ...f.moat.map((p) => ({ poly: p })),
          ...wafer.marks.map((m) => ({ poly: rectPoly(m.window) })),
          ...whiteText.map((p) => ({ poly: p })),
        ],
      },
    ],
  };
  for (const pts of decompose(frameRegion)) frame.boundaries.push({ layer: 'mesh', pts });

  cells.push(flat, frame);
  refs.push({ cell: flat.name, at: [0, 0] }, { cell: frame.name, at: [0, 0] });
  if (labelCell.boundaries.length) {
    cells.push(labelCell);
    refs.push({ cell: labelCell.name, at: [0, 0] });
  }
  return { cells, refs, frameBox, labelBoxes, labelCapBoxes, labelIssue, slivers };
}

/** Does a polygon (any shape) touch an axis-aligned box? */
function polygonTouchesBox(poly: readonly Pt[], b: Box): boolean {
  if (poly.some(([x, y]) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3])) return true;
  const corners: Pt[] = [[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]]];
  if (corners.some(([x, y]) => pointInPolygon(x, y, poly))) return true;
  // edge crossings
  for (let k = 0; k < poly.length; k++) {
    const a = poly[k];
    const c = poly[(k + 1) % poly.length];
    for (let e = 0; e < 4; e++) {
      if (segmentsCross(a, c, corners[e], corners[(e + 1) % 4])) return true;
    }
  }
  return false;
}

function segmentsCross(p1: Pt, p2: Pt, p3: Pt, p4: Pt): boolean {
  const d = (a: Pt, b: Pt, c: Pt) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const d1 = d(p3, p4, p1);
  const d2 = d(p3, p4, p2);
  const d3 = d(p1, p2, p3);
  const d4 = d(p1, p2, p4);
  return d1 * d2 < 0 && d3 * d4 < 0;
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
