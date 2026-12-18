// Everything the preview needs from one engine build, as plain data (no DOM).
// Built in the engine worker; the polygon sets are flat typed arrays, so they
// move to the main thread without copying. scene.ts turns them into Path2D.
import type { BuildResult, DesignSpec, FilmLatticeInfo, FilmRow, Pt } from '../../engine/index.ts';
import { CELL, clearCenterTest, filmFieldDiameter, filmLattice, filmRows, flattenLayer, holeReach, isHoleFilm, signedArea } from '../../engine/index.ts';
import type { ProcessProfile } from '../../engine/index.ts';

/** Closed rings: x, y pairs in xy; ring i ends (exclusive, in points) at ends[i]. */
export interface PolySet {
  xy: Float64Array;
  ends: Uint32Array;
}

export interface FilmScene {
  lat: FilmLatticeInfo;
  /** Runs of holes per line, indexed by line number a (runsByA[a - aMin]). */
  runsByA: (FilmRow[] | undefined)[];
  aMin: number;
  /** Hole shape around its centre. */
  shape: { kind: 'round'; r: number } | { kind: 'square'; h: number } | { kind: 'slot'; w: number; len: number };
  /** Distance from a hole centre to its farthest point. */
  reach: number;
  /** Radius of the hole field. */
  fieldR: number;
}

export interface DesignSceneData {
  /** Mesh shapes of one grid (grid-local), counter-clockwise, as exported. */
  mesh: PolySet;
  /** Layer-1 shapes of the grid cell (ID dots, bare-mesh openings), grid-local. */
  idDots: PolySet;
  film: FilmScene | null;
  meshR: number;
}

export interface SceneData {
  waferR: number;
  usableOutline: Pt[] | null;
  usableR: number;
  sites: Pt[];
  /** Design index of each site. */
  siteDesign: number[];
  /** Gold disc radius (shared by all designs). */
  gridR: number;
  /** Largest hole-field radius of all designs. */
  fieldR: number;
  designs: DesignSceneData[];
  /** Sector lines (from the centre, at the start angles) when the wafer has several designs. */
  sectors: { centre: Pt; starts: number[] } | null;
  /** Alignment marks (wafer coordinates): layer-1 features and layer-2 window pieces. */
  marks: { layer1: PolySet; layer2: PolySet; windows: [number, number, number, number][] };
  /** Wafer field (layer 1, removed) and frame (layer 2) around the grids. */
  field: { layer1: PolySet; layer2: PolySet };
}

/** Collects rings into one PolySet. */
export class PolyBuilder {
  private xy: number[] = [];
  private ends: number[] = [];
  private n = 0;

  /**
   * Add one ring, shifted by (dx, dy). With sameWinding, rings are turned
   * counter-clockwise, so overlaps stay filled with the non-zero rule.
   */
  add(pts: readonly Pt[], dx = 0, dy = 0, sameWinding = true) {
    if (pts.length < 3) return;
    const rev = sameWinding && signedArea(pts) < 0;
    for (let k = 0; k < pts.length; k++) {
      const p = pts[rev ? pts.length - 1 - k : k];
      this.xy.push(p[0] + dx, p[1] + dy);
    }
    this.n += pts.length;
    this.ends.push(this.n);
  }

  addAll(polys: readonly (readonly Pt[])[]) {
    for (const p of polys) this.add(p);
  }

  done(): PolySet {
    return { xy: Float64Array.from(this.xy), ends: Uint32Array.from(this.ends) };
  }
}

export function polySet(polys: readonly (readonly Pt[])[]): PolySet {
  const b = new PolyBuilder();
  b.addAll(polys);
  return b.done();
}

export function buildSceneData(spec: DesignSpec, profile: ProcessProfile, result: BuildResult): SceneData {
  const designs: DesignSceneData[] = spec.designs.map((d, k) => {
    const mesh = polySet(flattenLayer(result.library, result.designs[k].cell, 'mesh'));
    // Layer-1 shapes of the grid cell itself: ID dots, and for a bare mesh the
    // window openings (cheap to flatten: no film cell below).
    const idDots = polySet(
      d.film.type === 'bare'
        ? flattenLayer(result.library, result.designs[k].cell, 'holes')
        : [...result.designs[k].grid.idDots, ...result.designs[k].grid.rimText],
    );
    let film: FilmScene | null = null;
    if (isHoleFilm(d.film)) {
      const f = d.film;
      const field = filmFieldDiameter(d.grid.diameter, profile);
      const rows = filmRows(f, field, clearCenterTest(f, d.grid.mesh, result.designs[k].grid.meshR));
      const aMin = rows.length ? rows[0].a : 0;
      const runsByA: (FilmRow[] | undefined)[] = [];
      for (const r of rows) (runsByA[r.a - aMin] ??= []).push(r);
      const shape: FilmScene['shape'] =
        f.type === 'round' ? { kind: 'round', r: f.diameter / 2 } : f.type === 'square' ? { kind: 'square', h: f.side / 2 } : { kind: 'slot', w: f.width, len: f.length };
      film = { lat: filmLattice(f), runsByA, aMin, shape, reach: holeReach(f), fieldR: field / 2 };
    }
    return { mesh, idDots, film, meshR: result.designs[k].grid.meshR };
  });

  return {
    waferR: result.wafer.waferDiameter / 2,
    usableOutline: result.wafer.usableOutline,
    usableR: result.wafer.usableRadius,
    sites: result.wafer.sites.map((s) => [s.x, s.y] as const),
    siteDesign: result.wafer.sites.map((s) => s.design),
    gridR: result.grid.outerR,
    fieldR: Math.max(result.grid.outerR, ...designs.map((d) => d.film?.fieldR ?? 0)),
    designs,
    sectors: spec.designs.length > 1 ? { centre: result.wafer.sectors.centre, starts: result.wafer.sectors.starts } : null,
    marks: markData(result),
    field: fieldData(result),
  };
}

function markData(result: BuildResult): SceneData['marks'] {
  const layer1 = new PolyBuilder();
  const layer2 = new PolyBuilder();
  for (const c of result.library.cells) {
    if (!c.name.startsWith(CELL.alignPrefix)) continue;
    for (const b of c.boundaries) (b.layer === 'holes' ? layer1 : layer2).add(b.pts);
  }
  return { layer1: layer1.done(), layer2: layer2.done(), windows: result.wafer.marks.map((m) => m.window) };
}

function fieldData(result: BuildResult): SceneData['field'] {
  const layer1 = new PolyBuilder();
  const layer2 = new PolyBuilder();
  const cells = new Map(result.library.cells.map((c) => [c.name, c]));
  const top = cells.get(CELL.wafer);
  if (top) {
    for (const r of top.refs) {
      if (!r.cell.startsWith('FIELD') && r.cell !== 'FRAME' && r.cell !== 'LABEL') continue;
      for (const b of cells.get(r.cell)!.boundaries) (b.layer === 'holes' ? layer1 : layer2).add(b.pts, r.at[0], r.at[1], false);
    }
  }
  return { layer1: layer1.done(), layer2: layer2.done() };
}

/** The typed-array buffers of a SceneData, to transfer instead of copy. */
export function sceneBuffers(s: SceneData): ArrayBuffer[] {
  const sets: PolySet[] = [s.marks.layer1, s.marks.layer2, s.field.layer1, s.field.layer2, ...s.designs.flatMap((d) => [d.mesh, d.idDots])];
  return sets.flatMap((p) => [p.xy.buffer as ArrayBuffer, p.ends.buffer as ArrayBuffer]);
}
