// Canvas paths for the preview, made on the main thread from the worker's
// SceneData (sceneData.ts).
//
// Chrome gets much slower per point as one Path2D grows: the 6" wafer field
// (13,000 rings, 390,000 points) took 14 s as one path and 0.1 s as paths of
// about 2,000 points. So every layer is a list of paths of at most
// CHUNK_POINTS points. Layers drawn opaque only (overlaps between chunks
// would double a translucent colour).
import type { FilmScene, PolySet, SceneData } from './sceneData.ts';

export type { FilmScene } from './sceneData.ts';

const CHUNK_POINTS = 1500;

/** A layer as a few Path2D chunks; fill every chunk. */
export type Paths = Path2D[];

export interface DesignScene {
  meshPath: Paths;
  idDots: Paths;
  film: FilmScene | null;
  meshR: number;
}

export interface Scene extends Omit<SceneData, 'designs' | 'marks' | 'field'> {
  designs: DesignScene[];
  marks: { layer1: Paths; layer2: Paths; windows: [number, number, number, number][] };
  field: { layer1: Paths; layer2: Paths };
}

export function toPaths(set: PolySet): Paths {
  const { xy, ends } = set;
  const out: Paths = [];
  let path = new Path2D();
  let inPath = 0;
  let start = 0;
  for (let i = 0; i < ends.length; i++) {
    const end = ends[i];
    if (inPath > 0 && inPath + (end - start) > CHUNK_POINTS) {
      out.push(path);
      path = new Path2D();
      inPath = 0;
    }
    path.moveTo(xy[2 * start], xy[2 * start + 1]);
    for (let k = start + 1; k < end; k++) path.lineTo(xy[2 * k], xy[2 * k + 1]);
    path.closePath();
    inPath += end - start;
    start = end;
  }
  if (inPath > 0) out.push(path);
  return out;
}

export function toScene(data: SceneData): Scene {
  return {
    ...data,
    designs: data.designs.map((d) => ({ meshPath: toPaths(d.mesh), idDots: toPaths(d.idDots), film: d.film, meshR: d.meshR })),
    marks: { layer1: toPaths(data.marks.layer1), layer2: toPaths(data.marks.layer2), windows: data.marks.windows },
    field: { layer1: toPaths(data.field.layer1), layer2: toPaths(data.field.layer2) },
  };
}
