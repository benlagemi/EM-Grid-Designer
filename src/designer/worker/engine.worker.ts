// Engine worker: builds the design, runs the checks, prepares the preview
// data and writes the download files, off the main thread, so the page stays
// responsive during heavy changes. One message at a time (the client sends a
// new build only after the previous one has answered).
import { buildDesign, bundleFiles, bundleZip, runChecks, writeGds } from '../../engine/index.ts';
import type { BuildResult, DesignSpec } from '../../engine/index.ts';
import { PROFILE } from '../../config/profile.ts';
import { buildSceneData, sceneBuffers } from '../preview/sceneData.ts';
import { summarizeBuild, type EngineReply, type EngineRequest } from './protocol.ts';

// The last build, reused when a download asks for the same spec.
let last: { key: string; result: BuildResult } | null = null;

function build(spec: DesignSpec): BuildResult {
  const key = JSON.stringify(spec);
  if (last?.key === key) return last.result;
  const result = buildDesign(spec, PROFILE);
  last = { key, result };
  return result;
}

const post = (m: EngineReply, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

self.onmessage = (e: MessageEvent<EngineRequest>) => {
  const m = e.data;
  try {
    if (m.type === 'build') {
      const t0 = performance.now();
      const result = build(m.spec);
      const checks = runChecks(m.spec, PROFILE, result);
      const scene = buildSceneData(m.spec, PROFILE, result);
      post({ type: 'built', id: m.id, summary: summarizeBuild(result), checks, scene, ms: performance.now() - t0 }, sceneBuffers(scene));
    } else {
      const result = build(m.spec);
      let file: { name: string; data: Uint8Array; mime: string };
      if (m.which === 'gds') file = { name: `${m.base}.gds`, data: writeGds(result.library), mime: 'application/octet-stream' };
      else {
        const files = bundleFiles(m.spec, PROFILE, result, m.base, m.colours);
        if (m.which === 'zip') file = { name: `${m.base}.zip`, data: bundleZip(files), mime: 'application/zip' };
        else {
          const f = files.find((x) => x.name.endsWith(`.${m.which}`))!;
          file = { name: f.name, data: f.data, mime: f.type };
        }
      }
      post({ type: 'file', id: m.id, ...file }, [file.data.buffer as ArrayBuffer]);
    }
  } catch (err) {
    post({ type: 'error', id: m.id, message: err instanceof Error ? err.message : String(err) });
  }
};
