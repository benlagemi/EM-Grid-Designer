import { describe, expect, it } from 'vitest';
import { defaultSpec, labelTexts } from '../spec.ts';
import { buildDesign, CELL } from '../build.ts';
import type { ProcessProfile } from '../profile.ts';
import type { Pt } from '../types.ts';
import profileJson from '../../config/process-profile.json';
import { pointInPolygon, signedArea, translate } from '../geometry/polygon.ts';
import { capsule, layoutText, textAt } from '../text/text.ts';

const profile = profileJson as unknown as ProcessProfile;

function waferShapes(r: ReturnType<typeof buildDesign>) {
  const byName = new Map(r.library.cells.map((c) => [c.name, c]));
  const top = byName.get(CELL.wafer)!;
  const l1: Pt[][] = [];
  const l2: Pt[][] = [];
  for (const ref of top.refs) {
    if (!ref.cell.startsWith('FIELD') && ref.cell !== 'FRAME' && ref.cell !== 'LABEL') continue;
    for (const b of byName.get(ref.cell)!.boundaries) (b.layer === 'holes' ? l1 : l2).push(translate(b.pts, ref.at[0], ref.at[1]));
  }
  return { l1, l2 };
}

describe('Hershey text', () => {
  it('scales capitals to the requested height', () => {
    const L = layoutText('H', 1000);
    expect(L.bbox[1]).toBeCloseTo(0, 9); // baseline
    expect(L.bbox[3]).toBeCloseTo(1000 * (21 / 21), 6); // cap height: 'H' spans the full 21 units
  });

  it('places the left ink edge at x and the bottom of the capital box at y (descenders below)', () => {
    const t = textAt('Layer1', 1000, 140, 500, 700);
    expect(t.box[0]).toBeCloseTo(500, 9);
    expect(t.capBox[1]).toBeCloseTo(700, 9);
    expect(t.capBox[3] - t.capBox[1]).toBeCloseTo(1000, 9); // capitals 1000 um tall including the stroke
    expect(t.box[1]).toBeLessThan(700); // the y of Layer hangs below
  });

  it('capsules are convex and have the stroke width', () => {
    const c = capsule([0, 0], [100, 0], 20);
    expect(signedArea(c)).toBeGreaterThan(0);
    const ys = c.map((p) => p[1]);
    expect(Math.max(...ys) - Math.min(...ys)).toBeCloseTo(20, 9);
  });

  it('rejects characters the font cannot draw', () => {
    expect(() => layoutText('Ångström', 10)).toThrow();
  });
});

describe('frame ring and layer labels (Ruby LABEL)', { timeout: 60_000 }, () => {
  const r = buildDesign(defaultSpec(), profile);
  const { l1, l2 } = waferShapes(r);
  const fr = r.frame!;
  const P = profile.plateLabels;
  const ring = profile.waferField.ring;

  it('layer-1 ring of the profile width surrounds the frame', () => {
    const [x0, y0, x1, y1] = fr.box;
    const in1 = (x: number, y: number) => l1.some((p) => pointInPolygon(x, y, p));
    for (const [x, y] of [
      [(x0 + x1) / 2, y1 + ring / 2],
      [(x0 + x1) / 2, y0 - ring / 2],
      [x0 - ring / 2, (y0 + y1) / 2],
      [x1 + ring / 2, (y0 + y1) / 2],
      [x0 - ring / 2, y0 - ring / 2],
    ]) {
      expect(in1(x, y)).toBe(true);
    }
    expect(in1((x0 + x1) / 2, y1 + ring + 1)).toBe(false);
  });

  it('labels sit in the bottom-left corner: line 1 on layer 1 above line 2 cut from layer 2', () => {
    expect(fr.labelIssue).toBeNull();
    const [b1, b2] = fr.labelBoxes;
    expect(b2[0]).toBeCloseTo(fr.box[0] + P.margin, 6);
    // capital boxes: line 2 starts at the margin, line 1 one line pitch higher (Ruby LABEL)
    const [c1, c2] = fr.labelCapBoxes;
    expect(c2[1]).toBeCloseTo(fr.box[1] + P.margin, 6);
    expect(c1[1] - c2[1]).toBeCloseTo(P.height + P.lineGap, 6);
    // line 1: layer 1 inside its box; line 2: holes in the layer-2 frame inside its box
    const label = r.library.cells.find((c) => c.name === 'LABEL')!;
    expect(label.boundaries.length).toBeGreaterThan(20);
    for (const b of label.boundaries) for (const [x, y] of b.pts) {
      expect(x).toBeGreaterThanOrEqual(b1[0] - 1e-6);
      expect(y).toBeGreaterThanOrEqual(b1[1] - 1e-6); // ink box includes the descenders
    }
    // a point on a stroke of line 2 (first letter 'U' of "Untitled ...") is not gold
    const t2 = labelTexts(defaultSpec())[1];
    expect(t2.startsWith('Untitled')).toBe(true);
    const inGold = (x: number, y: number) => l2.some((p) => pointInPolygon(x, y, p));
    expect(inGold(b2[0] + P.strokeWidth / 2, c2[1] + P.height * 0.6)).toBe(false); // left stroke of the U
    expect(inGold(b2[0] - 200, c2[1] + P.height / 2)).toBe(true); // frame left of the label
  });

  it('can be switched off, and long labels are reported', () => {
    const s = defaultSpec();
    s.wafer.frame.ring = false;
    s.wafer.frame.labels = false;
    const off = buildDesign(s, profile);
    expect(off.frame!.labelBoxes).toHaveLength(0);
    expect(off.library.cells.some((c) => c.name === 'LABEL')).toBe(false);
    const t = defaultSpec();
    t.wafer.frame.layer1Label = 'X'.repeat(80);
    expect(buildDesign(t, profile).frame!.labelIssue).not.toBeNull();
  });
});
