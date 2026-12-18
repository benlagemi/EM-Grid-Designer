// Canvas 2D drawing with level of detail:
//   wafer view  - grid outlines only
//   grid view   - the exported mesh shapes of the grids on screen
//   close-up    - film holes, only those inside the visible area
import type { Paths, Scene } from './scene.ts';
import { lineSteps } from '../../engine/index.ts';

export interface View {
  /** World point (µm) at the canvas centre. */
  cx: number;
  cy: number;
  /** Zoom, CSS pixels per µm. */
  s: number;
}

export interface Layers {
  mesh: boolean;
  holes: boolean;
}

export interface RenderInfo {
  level: 'wafer' | 'grid' | 'close-up';
  holesDrawn: number;
  note: string | null;
}

/** A grid drawn smaller than this (px) shows as an outline only. */
const MESH_MIN_PX = 90;
/** Holes are drawn when their pitch is at least this many px. */
const HOLE_MIN_PITCH_PX = 4;
/** Never draw more holes than this in one frame. */
const MAX_HOLES = 60_000;
/** Never draw the mesh of more grids than this in one frame. */
const MAX_MESH_GRIDS = 80;

interface Colors {
  bg: string;
  wafer: string;
  waferEdge: string;
  usable: string;
  gridOutline: string;
  mesh: string;
  meshHatch: string;
  holes: string;
  holesDots: string;
  film: string;
  fieldL1: string;
  designs: string[];
  outside: string;
}

function readColors(el: Element): Colors {
  const cs = getComputedStyle(el);
  const v = (name: string) => cs.getPropertyValue(name).trim();
  return {
    bg: v('--canvas-bg'),
    wafer: v('--wafer'),
    waferEdge: v('--wafer-edge'),
    usable: v('--usable'),
    gridOutline: v('--grid-outline'),
    mesh: v('--layer-mesh'),
    meshHatch: v('--layer-mesh-hatch'),
    holes: v('--layer-holes'),
    holesDots: v('--layer-holes-dots'),
    film: v('--layer-film'),
    fieldL1: v('--layer-field'),
    designs: [v('--design-a'), v('--design-b'), v('--design-c')],
    outside: v('--outside-wafer'),
  };
}

// Layer patterns, as in KLayout: layer 2 (mesh) hatched, layer 1 (holes)
// dotted. Red and teal have similar lightness, so without colour vision
// (or in greyscale) the pattern is what tells the layers apart. The tiles are
// drawn in device pixels and pinned to the screen, so they stay crisp at any
// zoom and line up across neighbouring shapes.
type Pattern = 'hatch' | 'dots';
const tiles = new Map<string, HTMLCanvasElement>();

function tile(kind: Pattern, base: string, mark: string, dpr: number): HTMLCanvasElement {
  const key = `${kind}|${base}|${mark}|${dpr}`;
  let t = tiles.get(key);
  if (t) return t;
  const n = Math.max(4, Math.round((kind === 'hatch' ? 7 : 6) * dpr));
  t = document.createElement('canvas');
  t.width = t.height = n;
  const g = t.getContext('2d')!;
  g.fillStyle = base;
  g.fillRect(0, 0, n, n);
  if (kind === 'hatch') {
    g.strokeStyle = mark;
    g.lineWidth = 1.5 * dpr;
    g.beginPath();
    // One diagonal plus its wrapped corners, so the tile repeats seamlessly.
    for (const o of [-n, 0, n]) {
      g.moveTo(o, n);
      g.lineTo(o + n, 0);
    }
    g.stroke();
  } else {
    g.fillStyle = mark;
    g.beginPath();
    g.arc(n / 2, n / 2, 1.1 * dpr, 0, 2 * Math.PI);
    g.fill();
  }
  if (tiles.size > 32) tiles.clear();
  tiles.set(key, t);
  return t;
}

/** Fill a layer (one path or a list of chunks) with its colour and pattern, pinned to the screen. */
function fillLayer(ctx: CanvasRenderingContext2D, kind: Pattern, base: string, mark: string, paths: Path2D | Paths) {
  const dpr = window.devicePixelRatio || 1;
  const p = ctx.createPattern(tile(kind, base, mark, dpr), 'repeat');
  if (p) p.setTransform(ctx.getTransform().inverse());
  ctx.fillStyle = p ?? base;
  if (paths instanceof Path2D) ctx.fill(paths);
  else for (const path of paths) ctx.fill(path);
}

export function render(
  canvas: HTMLCanvasElement,
  scene: Scene,
  view: View,
  layers: Layers,
  width: number,
  height: number,
): RenderInfo {
  const ctx = canvas.getContext('2d')!;
  const dpr = window.devicePixelRatio || 1;
  const c = readColors(canvas);
  const { cx, cy, s } = view;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, width, height);

  // World coordinates from here on: µm, y up.
  ctx.setTransform(s * dpr, 0, 0, -s * dpr, (width / 2 - cx * s) * dpr, (height / 2 + cy * s) * dpr);
  const px = 1 / s; // one CSS pixel in µm
  const halfW = width / 2 / s;
  const halfH = height / 2 / s;
  const x0 = cx - halfW;
  const x1 = cx + halfW;
  const y0 = cy - halfH;
  const y1 = cy + halfH;

  // Wafer and usable area.
  ctx.beginPath();
  ctx.arc(0, 0, scene.waferR, 0, 2 * Math.PI);
  ctx.fillStyle = c.wafer;
  ctx.fill();
  ctx.lineWidth = 1.5 * px;
  ctx.strokeStyle = c.waferEdge;
  ctx.stroke();

  ctx.beginPath();
  if (scene.usableOutline) {
    scene.usableOutline.forEach(([x, y], k) => (k ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    ctx.closePath();
  } else {
    ctx.arc(0, 0, scene.usableR, 0, 2 * Math.PI);
  }
  ctx.setLineDash([6 * px, 4 * px]);
  ctx.lineWidth = px;
  ctx.strokeStyle = c.usable;
  ctx.stroke();
  ctx.setLineDash([]);

  // Wafer field around the grids: layer 2 frame and layer 1 (removed) field.
  if (layers.mesh) fillLayer(ctx, 'hatch', c.mesh, c.meshHatch, scene.field.layer2);
  // Layer-1 field (and the layer-1 label line) dotted like the holes, so it
  // stays readable on the teal frame, where red and teal have equal lightness.
  if (layers.holes) fillLayer(ctx, 'dots', c.fieldL1, c.holesDots, scene.field.layer1);

  // Grids that touch the screen (with their design index).
  const reach = scene.fieldR;
  const visible: [number, number, number][] = [];
  scene.sites.forEach(([x, y], k) => {
    if (x + reach >= x0 && x - reach <= x1 && y + reach >= y0 && y - reach <= y1) visible.push([x, y, scene.siteDesign[k]]);
  });
  const gridPx = 2 * scene.gridR * s;
  const drawMesh = gridPx >= MESH_MIN_PX && visible.length <= MAX_MESH_GRIDS;
  const pitches = scene.designs.filter((d) => d.film).map((d) => Math.min(d.film!.lat.px, d.film!.lat.py));
  const holePitchPx = pitches.length ? Math.min(...pitches) * s : 0;
  const level: RenderInfo['level'] = !drawMesh ? 'wafer' : holePitchPx >= HOLE_MIN_PITCH_PX ? 'close-up' : 'grid';
  let note: string | null = null;
  const anyFilm = scene.designs.some((d) => d.film);

  // Film area (light tint) when the holes are too small to draw.
  if (layers.holes && level !== 'close-up') {
    ctx.fillStyle = c.film;
    for (const [x, y, d] of visible) {
      const f = scene.designs[d].film;
      if (!f) continue;
      ctx.beginPath();
      ctx.arc(x, y, f.fieldR, 0, 2 * Math.PI);
      ctx.fill();
    }
  }

  if (drawMesh) {
    for (const [x, y, d] of visible) {
      ctx.save();
      ctx.translate(x, y);
      if (layers.mesh) fillLayer(ctx, 'hatch', c.mesh, c.meshHatch, scene.designs[d].meshPath);
      if (layers.holes) fillLayer(ctx, 'dots', c.holes, c.holesDots, scene.designs[d].idDots);
      ctx.restore();
    }
  } else {
    // Wafer view: outlines only, tinted per design when there are sectors.
    ctx.lineWidth = Math.max(px, 0.6 * px);
    ctx.strokeStyle = c.gridOutline;
    scene.designs.forEach((_, d) => {
      ctx.fillStyle = scene.designs.length > 1 ? c.designs[d] : c.mesh;
      ctx.globalAlpha = layers.mesh ? (scene.designs.length > 1 ? 0.75 : 0.35) : 0;
      ctx.beginPath();
      for (const [x, y, dd] of visible) {
        if (dd !== d) continue;
        ctx.moveTo(x + scene.gridR, y);
        ctx.arc(x, y, scene.gridR, 0, 2 * Math.PI);
      }
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.stroke();
    });
    if (visible.length > MAX_MESH_GRIDS && gridPx >= MESH_MIN_PX) note = 'Zoom in to see the mesh.';
  }

  // Sector lines (documentation only, not in the GDS).
  if (scene.sectors) {
    ctx.setLineDash([8 * px, 6 * px]);
    ctx.lineWidth = 1.5 * px;
    ctx.strokeStyle = c.waferEdge;
    const [sx0, sy0] = scene.sectors.centre;
    for (const a of scene.sectors.starts) {
      ctx.beginPath();
      ctx.moveTo(sx0, sy0);
      ctx.lineTo(sx0 + 2 * scene.waferR * Math.cos((a * Math.PI) / 180), sy0 + 2 * scene.waferR * Math.sin((a * Math.PI) / 180));
      ctx.stroke();
    }
    ctx.setLineDash([]);
  }

  // Alignment marks: layer-2 window pieces, then layer-1 features on top.
  const onScreen = scene.marks.windows.some(([a, b, c2, d]) => c2 >= x0 && a <= x1 && d >= y0 && b <= y1);
  if (onScreen) {
    if (layers.mesh) fillLayer(ctx, 'hatch', c.mesh, c.meshHatch, scene.marks.layer2);
    if (layers.holes) fillLayer(ctx, 'dots', c.holes, c.holesDots, scene.marks.layer1);
    // Window outline, so the marks are easy to find in the wafer view.
    ctx.lineWidth = 1.5 * px;
    ctx.strokeStyle = c.gridOutline;
    for (const [a, b, c2, d] of scene.marks.windows) ctx.strokeRect(a, b, c2 - a, d - b);
  }

  let holesDrawn = 0;
  if (layers.holes && anyFilm && level === 'close-up') {
    const path = new Path2D();
    outer: for (const [gx, gy, d] of visible) {
      const f = scene.designs[d].film;
      if (!f) continue;
      const { along, across } = lineSteps(f.lat);
      const rowsAxis = f.lat.axis === 'x';
      // Visible rectangle in grid-local coordinates, padded by one hole:
      // u = along a line, v = across the lines.
      const r = f.reach;
      const [u0, u1, v0, v1] = rowsAxis ? [x0 - gx - r, x1 - gx + r, y0 - gy - r, y1 - gy + r] : [y0 - gy - r, y1 - gy + r, x0 - gx - r, x1 - gx + r];
      const aLo = Math.max(f.aMin, Math.ceil(v0 / across));
      const aHi = Math.min(f.aMin + f.runsByA.length - 1, Math.floor(v1 / across));
      for (let a = aLo; a <= aHi; a++) {
        const runs = f.runsByA[a - f.aMin];
        if (!runs) continue;
        const off = f.lat.offsetOdd && Math.abs(a) % 2 === 1 ? along / 2 : 0;
        for (const run of runs) {
          const bLo = Math.max(run.bFirst, Math.ceil((u0 - off) / along));
          const bHi = Math.min(run.bLast, Math.floor((u1 - off) / along));
          for (let b = bLo; b <= bHi; b++) {
            const u = b * along + off;
            const v = a * across;
            const x = gx + (rowsAxis ? u : v);
            const y = gy + (rowsAxis ? v : u);
            const sh = f.shape;
            if (sh.kind === 'square') path.rect(x - sh.h, y - sh.h, 2 * sh.h, 2 * sh.h);
            else if (sh.kind === 'round') {
              path.moveTo(x + sh.r, y);
              path.arc(x, y, sh.r, 0, 2 * Math.PI);
            } else {
              const rr = sh.w / 2;
              const c = sh.len / 2 - rr;
              path.moveTo(x + rr, y - c);
              path.arc(x, y + c, rr, 0, Math.PI);
              path.arc(x, y - c, rr, Math.PI, 2 * Math.PI);
              path.closePath();
            }
            if (++holesDrawn >= MAX_HOLES) {
              note = 'Too many holes on screen: zoom in further to see all of them.';
              break outer;
            }
          }
        }
      }
    }
    fillLayer(ctx, 'dots', c.holes, c.holesDots, path);
  } else if (layers.holes && anyFilm && level === 'grid') {
    note = 'Zoom in further to see the film holes.';
  }

  // Dim everything outside the wafer (the layer-2 frame is a rectangle that
  // reaches past the wafer edge), then draw the wafer edge clearly on top.
  ctx.beginPath();
  ctx.rect(x0 - 10 * px, y0 - 10 * px, x1 - x0 + 20 * px, y1 - y0 + 20 * px);
  ctx.moveTo(scene.waferR, 0);
  ctx.arc(0, 0, scene.waferR, 0, 2 * Math.PI);
  ctx.fillStyle = c.outside;
  ctx.fill('evenodd');
  ctx.beginPath();
  ctx.arc(0, 0, scene.waferR, 0, 2 * Math.PI);
  ctx.lineWidth = 2.5 * px;
  ctx.strokeStyle = c.waferEdge;
  ctx.stroke();

  drawScaleBar(ctx, dpr, s, height);
  return { level, holesDrawn, note };
}

function drawScaleBar(ctx: CanvasRenderingContext2D, dpr: number, s: number, height: number) {
  // Longest 1-2-5 length that fits in ~120 px.
  const target = 120 / s;
  const p = 10 ** Math.floor(Math.log10(target));
  const len = [5, 2, 1].map((m) => m * p).find((v) => v <= target) ?? p;
  const w = len * s;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const x = 14;
  const y = height - 16;
  const cs = getComputedStyle(ctx.canvas);
  const fg = cs.getPropertyValue('--fg').trim();
  ctx.font = '12px system-ui, sans-serif';
  const label = formatLength(len);
  ctx.fillStyle = cs.getPropertyValue('--surface').trim();
  ctx.globalAlpha = 0.9;
  ctx.fillRect(x - 6, y - 24, Math.max(w, ctx.measureText(label).width) + 12, 30);
  ctx.globalAlpha = 1;
  ctx.strokeStyle = fg;
  ctx.fillStyle = fg;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y - 4);
  ctx.lineTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y - 4);
  ctx.stroke();
  ctx.fillText(label, x, y - 8);
}

export function formatLength(um: number): string {
  if (um >= 1000) return `${+(um / 1000).toPrecision(3)} mm`;
  if (um >= 1) return `${+um.toPrecision(3)} µm`;
  return `${+(um * 1000).toPrecision(3)} nm`;
}
