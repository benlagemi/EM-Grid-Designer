import { describe, expect, it } from 'vitest';
import type { Pt } from '../types.ts';
import { antiSliver, type Shape } from './antisliver.ts';
import { signedArea } from '../geometry/polygon.ts';
import { buildDesign } from '../build.ts';
import { defaultSpec } from '../spec.ts';
import type { ProcessProfile } from '../profile.ts';
import profileJson from '../../config/process-profile.json';

const profile = profileJson as unknown as ProcessProfile;
const box = (x0: number, y0: number, x1: number, y1: number): Pt[] => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const area = (p: Pt[]) => Math.abs(signedArea(p));
const lim = { s: 1, minFeature: 1, minSpacing: 1 };

describe('anti-sliver (Ruby sized(-1).sized(1))', () => {
  it('trims a 60° corner by h = s/sin(α/2) - s(sin(α/2) + cos(α/2))', () => {
    // Field = big box; obstacle = a wedge leaving a red 60° corner at the origin:
    // red region is the part of the box outside the obstacle, between the x axis and the 60° ray.
    const outline: Shape = { pts: box(-50, -50, 50, 50), kind: 'outline' };
    // obstacles: everything below y = 0 (in the box) and everything left of the 60° ray
    const below: Shape = { pts: box(-60, -60, 60, 0), kind: 'obstacle' };
    const ray = (r: number): Pt => [r * Math.cos(Math.PI / 3), r * Math.sin(Math.PI / 3)];
    const left: Shape = { pts: [[0, 0], ray(100), [-100, 100], [-100, 0]], kind: 'obstacle' };
    const res = antiSliver({ shapes: [outline, below, left], ...lim });
    expect(res.corners).toHaveLength(1);
    const half = Math.PI / 6;
    const h = 1 / Math.sin(half) - (Math.sin(half) + Math.cos(half));
    expect(h).toBeCloseTo(0.634, 3);
    const tri = res.cuts[0];
    // triangle area = h^2 tan(α/2)
    expect(area(tri)).toBeCloseTo(h * h * Math.tan(half), 6);
  });

  it('leaves corners of 90° and more alone', () => {
    const outline: Shape = { pts: box(-50, -50, 50, 50), kind: 'outline' };
    const obstacle: Shape = { pts: box(-60, -60, 0, 0), kind: 'obstacle' };
    expect(antiSliver({ shapes: [outline, obstacle], ...lim }).cuts).toHaveLength(0);
  });

  it('removes a band narrower than 2 s between two shapes', () => {
    const outline: Shape = { pts: box(-50, -50, 50, 50), kind: 'outline' };
    const a: Shape = { pts: box(-30, -20, -0.6, 20), kind: 'obstacle' };
    const b: Shape = { pts: box(0.6, -20, 30, 20), kind: 'obstacle' }; // 1.2 µm red band between them
    const res = antiSliver({ shapes: [outline, a, b], ...lim });
    expect(res.bands.length).toBeGreaterThan(0);
    expect(res.bands[0].width).toBeCloseTo(1.2, 6);
  });

  it('4" wafer: trims the same acute corners next to the mark windows as the Ruby masks (2.16 µm² in all)', () => {
    const r = buildDesign(defaultSpec(), profile);
    const s = r.slivers!;
    const areas = s.cuts.map(area).sort((x, y) => y - x);
    expect(areas.filter((x) => x > 0.2)).toHaveLength(9); // the 0.23 µm² tips seen in the KLayout XOR
    expect(areas.reduce((x, y) => x + y, 0)).toBeCloseTo(2.157, 2);
    expect(s.bands).toHaveLength(0);
    expect(s.narrow).toHaveLength(0);
  }, 60_000);
});
