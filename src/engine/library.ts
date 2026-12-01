// Helpers for walking the hierarchical Library.
import type { Cell, LayerKey, Library, Pt } from './types.ts';

export function cellMap(lib: Library): Map<string, Cell> {
  return new Map(lib.cells.map((c) => [c.name, c]));
}

/** Count of placements of `target` reachable from `from` (instances, not polygons). */
export function countInstances(lib: Library, from: string, target: string): number {
  const map = cellMap(lib);
  const memo = new Map<string, number>();
  const count = (name: string): number => {
    if (name === target) return 1;
    const cached = memo.get(name);
    if (cached !== undefined) return cached;
    const c = map.get(name);
    if (!c) throw new Error(`missing cell ${name}`);
    let n = 0;
    for (const r of c.refs) n += count(r.cell);
    for (const a of c.arrays) n += a.cols * a.rows * count(a.cell);
    memo.set(name, n);
    return n;
  };
  return count(from);
}

/**
 * Flattened polygons of one layer under `from`, in that cell's coordinates.
 * Only for small cells (a grid's mesh); never call it on the film or the wafer.
 */
export function flattenLayer(lib: Library, from: string, layer: LayerKey, limit = 1_000_000): Pt[][] {
  const map = cellMap(lib);
  const out: Pt[][] = [];
  // Skip subtrees without shapes on this layer (e.g. the film when asking for the mesh).
  const has = new Map<string, boolean>();
  const hasLayer = (name: string): boolean => {
    const cached = has.get(name);
    if (cached !== undefined) return cached;
    const c = map.get(name);
    if (!c) throw new Error(`missing cell ${name}`);
    const v =
      c.boundaries.some((b) => b.layer === layer) ||
      c.refs.some((r) => hasLayer(r.cell)) ||
      c.arrays.some((a) => hasLayer(a.cell));
    has.set(name, v);
    return v;
  };
  const walk = (name: string, dx: number, dy: number) => {
    if (!hasLayer(name)) return;
    const c = map.get(name);
    if (!c) throw new Error(`missing cell ${name}`);
    for (const b of c.boundaries) {
      if (b.layer !== layer) continue;
      if (out.length >= limit) throw new Error('flattenLayer: too many polygons');
      out.push(b.pts.map(([x, y]) => [x + dx, y + dy] as const));
    }
    for (const r of c.refs) walk(r.cell, dx + r.at[0], dy + r.at[1]);
    for (const a of c.arrays) {
      for (let i = 0; i < a.cols; i++) {
        for (let k = 0; k < a.rows; k++) {
          walk(
            a.cell,
            dx + a.origin[0] + i * a.colStep[0] + k * a.rowStep[0],
            dy + a.origin[1] + i * a.colStep[1] + k * a.rowStep[1],
          );
        }
      }
    }
  };
  walk(from, 0, 0);
  return out;
}
