import { describe, expect, it } from 'vitest';
import { buildDesign, CELL } from '../build.ts';
import { defaultDesign, defaultSpec, type DesignSpec } from '../spec.ts';
import { flattenLayer } from '../library.ts';
import type { ProcessProfile } from '../profile.ts';
import type { Pt } from '../types.ts';
import profileJson from '../../config/process-profile.json';
import { meshIslands, runChecks, summarize } from './checks.ts';

const profile = profileJson as unknown as ProcessProfile;

function checksFor(spec: DesignSpec, p: ProcessProfile = profile) {
  return runChecks(spec, p, buildDesign(spec, p));
}

describe('design checks', () => {
  it('the default design passes everything (the placeholder profile is a warning)', () => {
    const c = checksFor(defaultSpec());
    const s = summarize(c);
    expect(s.fail).toBe(0);
    expect(c.find((x) => x.id === 'profile')!.status).toBe('warn');
    expect(c.find((x) => x.id === 'd0.islands')!.status).toBe('pass');
    expect(c.find((x) => x.id === 'wafer.held')!.status).toBe('pass');
    expect(c.find((x) => x.id === 'wafer.slivers')!.status).toBe('pass');
  }, 60_000);

  it('fails features below the minimum feature of a stricter profile', () => {
    const strict = { ...profile, minFeature: 50, minSpacing: 5 } as ProcessProfile;
    const c = checksFor(defaultSpec(), strict);
    expect(c.find((x) => x.id === 'd0.bar')!.status).toBe('fail'); // 40 µm bar < 50
    expect(c.find((x) => x.id === 'd0.hole')!.status).toBe('fail'); // 2 µm holes
    expect(c.find((x) => x.id === 'd0.holegap')!.status).toBe('fail'); // 1 µm foil < 5
    expect(c.find((x) => x.id === 'd0.rim')!.status).toBe('pass');
  }, 60_000);

  it('bare mesh: checks openings and the foil kept under the bars', () => {
    const s = defaultSpec();
    s.designs[0].film = { type: 'bare', openingOffset: 19.8 };
    const strict = { ...profile, minSpacing: 1 } as ProcessProfile;
    const c = checksFor(s, strict);
    expect(c.find((x) => x.id === 'd0.lip')!.status).toBe('fail'); // 40 - 2*19.8 = 0.4 µm < 1
  }, 60_000);

  it('warns when the grid has no side indicator', () => {
    const s = defaultSpec();
    s.institution = '';
    expect(checksFor(s).find((x) => x.id === 'text.none')!.status).toBe('warn');
  }, 60_000);

  it('per-design checks and sector clearance with several designs', () => {
    const s = defaultSpec();
    s.designs = [defaultDesign('A'), defaultDesign('B')];
    s.designs[1].grid.mesh = { type: 'hex', pitch: 59, bar: 9 };
    const c = checksFor(s);
    expect(c.some((x) => x.id === 'd1.islands' && x.status === 'pass')).toBe(true);
    expect(c.find((x) => x.id === 'wafer.sectors')!.status).toBe('pass');
    expect(c.find((x) => x.id === 'd1.dot')!.status).toBe('pass');
  }, 60_000);
});

describe('mesh islands', () => {
  it('finds a floating shape that touches nothing', () => {
    const r = buildDesign(defaultSpec(), profile, { gridOnly: true });
    const shapes = flattenLayer(r.library, CELL.grid, 'mesh');
    expect(meshIslands(shapes, r.grid.meshR)).toBe(0);
    // a small square in the middle of a window (window centre at the origin for 200 mesh)
    const island: Pt[] = [[-5, -5], [5, -5], [5, 5], [-5, 5]];
    expect(meshIslands([...shapes, island], r.grid.meshR)).toBe(1);
  });
});
