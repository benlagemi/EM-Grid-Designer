import { describe, expect, it } from 'vitest';
import { buildDesign, CELL } from '../build.ts';
import { defaultDesign, defaultSpec, loadSpec, validateSpec } from '../spec.ts';
import { flattenLayer } from '../library.ts';
import type { ProcessProfile } from '../profile.ts';
import profileJson from '../../config/process-profile.json';
import { pointInPolygon } from './polygon.ts';
import { idDotPolygons } from './rim.ts';
import { rimText } from './rimtext.ts';

const profile = profileJson as unknown as ProcessProfile;
const P = profile.institutionText;

describe('institution name in the rim', () => {
  const r = buildDesign(defaultSpec(), profile, { gridOnly: true });
  const t = r.grid.rimText;
  const gold = flattenLayer(r.library, CELL.grid, 'mesh');
  const holes = r.library.cells.find((c) => c.name === CELL.grid)!.boundaries.filter((b) => b.layer === 'holes');

  it('defaults to TECHNION, centred at the top of the rim, inside it with clearance', () => {
    expect(defaultSpec().institution).toBe('TECHNION');
    expect(t.length).toBeGreaterThan(20);
    const xs = t.flat().map((p) => p[0]);
    expect((Math.min(...xs) + Math.max(...xs)) / 2).toBeCloseTo(0, 6);
    for (const [x, y] of t.flat()) {
      const rr = Math.hypot(x, y);
      expect(rr).toBeGreaterThanOrEqual(r.grid.meshR + P.clearance - 1e-9);
      expect(rr).toBeLessThanOrEqual(r.grid.outerR - P.clearance + 1e-9);
      expect(y).toBeGreaterThan(0);
    }
  });

  it('capital letters are the profile height (stroke included)', () => {
    const ys = t.flat().map((p) => p[1]);
    // TECHNION has no descenders: ink height = capital height
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(P.height, 6);
  });

  it('is drawn on layer 1 and cut out of the layer-2 rim', () => {
    expect(holes.length).toBe(t.length);
    for (const st of t.slice(0, 10)) {
      const cx = st.reduce((a, q) => a + q[0], 0) / st.length;
      const cy = st.reduce((a, q) => a + q[1], 0) / st.length;
      expect(gold.some((p) => pointInPolygon(cx, cy, p))).toBe(false);
    }
    // gold right next to the text
    const ys = t.flat().map((p) => p[1]);
    // (x = 3: x = 0 lies exactly on the 90° boundary between two rim pieces)
    expect(gold.some((p) => pointInPolygon(3, Math.max(...ys) + 8, p))).toBe(true);
  });

  it('reports a name that is too long, and one that would reach the ID dots', () => {
    const s = defaultSpec();
    s.institution = 'A VERY LONG INSTITUTION NAME THAT DOES NOT FIT';
    expect(validateSpec(s, profile).map((i) => i.path)).toContain('institution');
    // Directly: a long text in a narrower rim with dots in the way
    const dots = idDotPolygons(1504.5, 215, { ...profile.designId, count: 3 });
    const res = rimText('WWWWWWWWWWWWWWWW', 1504.5, 215, dots, P);
    expect(res.issue).not.toBeNull();
  });

  it('can be empty (no side indicator) and old specs get TECHNION', () => {
    const s = defaultSpec();
    s.institution = '';
    expect(validateSpec(s, profile)).toEqual([]);
    expect(buildDesign(s, profile, { gridOnly: true }).grid.rimText).toHaveLength(0);
    const d = defaultDesign();
    const old = { version: 1, name: 'x', grid: { ...d.grid, orientationMark: { enabled: true } }, film: d.film, wafer: { size: '4in', pitch: 3440 } };
    const v2 = loadSpec(old);
    expect(v2.institution).toBe('TECHNION');
    expect('orientationMark' in v2.designs[0].grid).toBe(false);
  });
});
