import { describe, expect, it } from 'vitest';
import { buildDesign, defaultSpec } from '../../engine/index.ts';
import { PROFILE } from '../../config/profile.ts';
import { PolyBuilder, buildSceneData, sceneBuffers } from './sceneData.ts';

describe('preview scene data', () => {
  it('stores rings flat and turns clockwise rings counter-clockwise', () => {
    const b = new PolyBuilder();
    b.add([[0, 0], [0, 1], [1, 1], [1, 0]]); // clockwise
    b.add([[0, 0], [2, 0], [2, 2]], 10, 20, false);
    const s = b.done();
    expect([...s.ends]).toEqual([4, 7]);
    expect([...s.xy.slice(0, 8)]).toEqual([1, 0, 1, 1, 0, 1, 0, 0]);
    expect([...s.xy.slice(8)]).toEqual([10, 20, 12, 20, 12, 22]);
  });

  it('holds the whole wafer as transferable typed arrays', { timeout: 60_000 }, () => {
    const spec = defaultSpec();
    const result = buildDesign(spec, PROFILE);
    const d = buildSceneData(spec, PROFILE, result);
    expect(d.sites.length).toBe(result.stats.gridCount);
    expect(d.field.layer1.ends.length).toBeGreaterThan(100);
    expect(d.designs[0].mesh.ends.length).toBeGreaterThan(0);
    // every buffer is distinct, so all can be transferred together
    const bufs = sceneBuffers(d);
    expect(new Set(bufs).size).toBe(bufs.length);
    // survives a structured clone (what postMessage does)
    const copy = structuredClone(d);
    expect(copy.field.layer2.xy.length).toBe(d.field.layer2.xy.length);
  });
});
