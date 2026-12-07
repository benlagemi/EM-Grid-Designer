import { describe, expect, it } from 'vitest';
import { defaultSpec } from '../spec.ts';
import { waferLayout } from '../wafer.ts';
import type { ProcessProfile } from '../profile.ts';
import type { Pt } from '../types.ts';
import profileJson from '../../config/process-profile.json';
import { pointInPolygon, signedArea } from '../geometry/polygon.ts';

const profile = profileJson as unknown as ProcessProfile;

describe.each(['2in', '4in', '6in'])('wafer field (%s)', (size) => {
  const spec = defaultSpec();
  spec.wafer.size = size;
  const w = waferLayout(spec, profile);
  const f = w.field;
  const d = f.moatWidth;
  const hexArea = Math.abs(signedArea(f.hexes[0]));

  it('hull outline is one counter-clockwise loop enclosing all hexagons', () => {
    expect(f.outline).toHaveLength(1);
    expect(signedArea(f.outline[0])).toBeGreaterThan(0);
    expect(signedArea(f.outline[0])).toBeCloseTo(hexArea * w.sites.length, 0);
    // hexagon edges are P/sqrt(3) long; every outline vertex turns by +-60 deg
    const L = f.outline[0];
    for (let k = 0; k < L.length; k++) {
      const a = L[k];
      const b = L[(k + 1) % L.length];
      const c = L[(k + 2) % L.length];
      const e1 = [b[0] - a[0], b[1] - a[1]];
      const e2 = [c[0] - b[0], c[1] - b[1]];
      const turn = (Math.atan2(e1[0] * e2[1] - e1[1] * e2[0], e1[0] * e2[0] + e1[1] * e2[1]) * 180) / Math.PI;
      expect(Math.abs(Math.abs(turn) - 60)).toBeLessThan(1e-3); // RC_HALF is snapped to 1 nm
    }
  });

  it('grown outline has the mitre-offset area A + perimeter*d + d^2 * sum(tan(turn/2))', () => {
    const L = f.outline[0];
    let per = 0;
    let tanSum = 0;
    for (let k = 0; k < L.length; k++) {
      const a = L[k];
      const b = L[(k + 1) % L.length];
      const c = L[(k + 2) % L.length];
      per += Math.hypot(b[0] - a[0], b[1] - a[1]);
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      tanSum += Math.tan(((Math.sign(cross) * 60) / 2) * (Math.PI / 180));
    }
    const expected = signedArea(L) + per * d + d * d * tanSum;
    expect(signedArea(f.fieldOutline[0])).toBeCloseTo(expected, 3);
  });

  it('hexagons + moat pieces cover exactly the grown outline (sampled)', () => {
    const pieces: Pt[][] = [...f.hexes, ...f.moat];
    const inUnion = (x: number, y: number) => pieces.some((p) => pointInPolygon(x, y, p));
    const inOutline = (x: number, y: number) => pointInPolygon(x, y, f.fieldOutline[0]);
    const xs = f.fieldOutline[0].map((p) => p[0]);
    const ys = f.fieldOutline[0].map((p) => p[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs) - 500, Math.max(...xs) + 500, Math.min(...ys) - 500, Math.max(...ys) + 500];
    let seed = 5;
    const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
    // Concentrate samples near the boundary, where mistakes would show.
    const L = f.fieldOutline[0];
    for (let k = 0; k < 3000; k++) {
      let x: number;
      let y: number;
      if (k % 3 === 0) {
        x = x0 + rnd() * (x1 - x0);
        y = y0 + rnd() * (y1 - y0);
      } else {
        const v = L[Math.floor(rnd() * L.length)];
        x = v[0] + (rnd() - 0.5) * 3000;
        y = v[1] + (rnd() - 0.5) * 3000;
      }
      const e = inOutline(x, y);
      const clear = [[0.01, 0], [-0.01, 0], [0, 0.01], [0, -0.01]].every(([dx, dy]) => inOutline(x + dx, y + dy) === e);
      if (!clear) continue;
      expect(inUnion(x, y), `(${x}, ${y})`).toBe(e);
    }
  });
});
