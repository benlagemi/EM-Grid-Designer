// Messages between the Designer and the engine worker (engine.worker.ts).
import type { BuildResult, BuildStats, Check, DesignSpec, LypColours } from '../../engine/index.ts';
import type { SceneData } from '../preview/sceneData.ts';

export type FileKind = 'gds' | 'csv' | 'json' | 'txt' | 'lyp' | 'zip';

export type EngineRequest =
  | { type: 'build'; id: number; spec: DesignSpec }
  | { type: 'file'; id: number; spec: DesignSpec; which: FileKind; base: string; colours: LypColours };

/** What the Designer shows from one build (the full result stays in the worker). */
export interface BuildSummary {
  /** First design, except gridCount and holesOnWafer (whole wafer). */
  stats: BuildStats;
  designs: { stats: BuildStats; idDots: number }[];
  marks: number;
  removedForMarks: number;
  struts: { bridges: number; spokes: number; skipped: number } | null;
  /** Distance of the nearest grid to a sector line (µm). */
  sectorLineGap: number;
  labelIssue: string | null;
}

export interface BuiltReply {
  type: 'built';
  id: number;
  summary: BuildSummary;
  checks: Check[];
  scene: SceneData;
  /** Time spent in the worker (ms). */
  ms: number;
}

export type EngineReply =
  | BuiltReply
  | { type: 'file'; id: number; name: string; mime: string; data: Uint8Array }
  | { type: 'error'; id: number; message: string };

export function summarizeBuild(r: BuildResult): BuildSummary {
  return {
    stats: r.stats,
    designs: r.designs.map((d) => ({ stats: d.stats, idDots: d.grid.idDots.length })),
    marks: r.wafer.marks.length,
    removedForMarks: r.wafer.removedForMarks,
    struts: r.struts && { bridges: r.struts.bridges, spokes: r.struts.spokes, skipped: r.struts.skipped },
    sectorLineGap: r.wafer.sectors.lineGap,
    labelIssue: r.frame?.labelIssue ?? null,
  };
}
