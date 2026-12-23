import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_LAYER_COLOURS, LAYER1_COLOURS, LAYER2_COLOURS, MIN_PAIR_DELTA_E, THEME_SURFACES } from '../content/layer-colours.ts';
import { DEFAULT_LYP_COLOURS } from '../engine/export/lyp.ts';
import {
  LAYER_COLOURS_KEY,
  contrast,
  layerColourCss,
  loadLayerColours,
  lypColours,
  mix,
  pairAllowed,
  pairDeltaE,
  saveLayerColours,
} from './layerColours.ts';

const css = readFileSync(new URL('../styles.css', import.meta.url), 'utf8');
const block = (sel: string) => {
  const i = css.indexOf(`${sel} {`);
  return css.slice(i, css.indexOf('}', i));
};
const cssVar = (sel: string, name: string) => block(sel).match(new RegExp(`${name}:\\s*([^;]+);`))![1].trim();
const THEMES = [
  ['light', ':root'],
  ['dark', "[data-theme='dark']"],
] as const;

describe('layer colours', () => {
  it('the theme surfaces match styles.css', () => {
    for (const [t, sel] of THEMES) {
      expect(cssVar(sel, '--wafer')).toBe(THEME_SURFACES[t].wafer);
      expect(cssVar(sel, '--canvas-bg')).toBe(THEME_SURFACES[t].canvas);
    }
  });

  it('the defaults reproduce the stylesheet colours exactly', () => {
    const out = layerColourCss(DEFAULT_LAYER_COLOURS);
    for (const [t, sel] of THEMES) {
      const line = out.split('\n')[t === 'light' ? 0 : 1];
      for (const name of ['--layer-holes', '--layer-field', '--layer-mesh', '--layer-film'])
        expect(line, `${t} ${name}`).toContain(`${name}: ${cssVar(sel, name).split('/*')[0].trim()};`);
    }
    expect(lypColours(DEFAULT_LAYER_COLOURS)).toEqual(DEFAULT_LYP_COLOURS);
    // The override must out-rank the stylesheet's theme selectors.
    expect(css).toContain(":root[data-theme='dark'] {");
    expect(out).toContain("html:root[data-theme='dark'] {");
    expect(out.startsWith('html:root {')).toBe(true);
  });

  it('every colour has 3:1 contrast with the wafer and the canvas in both themes', () => {
    for (const c of [...LAYER1_COLOURS, ...LAYER2_COLOURS])
      for (const t of ['light', 'dark'] as const) {
        expect(contrast(c[t], THEME_SURFACES[t].wafer), `${c.id} ${t} wafer`).toBeGreaterThanOrEqual(3);
        expect(contrast(c[t], THEME_SURFACES[t].canvas), `${c.id} ${t} canvas`).toBeGreaterThanOrEqual(3);
      }
  });

  it('about six pastel-ish colours per layer, unique ids, defaults first', () => {
    for (const list of [LAYER1_COLOURS, LAYER2_COLOURS]) {
      expect(list.length).toBe(6);
      expect(new Set(list.map((c) => c.id)).size).toBe(6);
    }
    expect(LAYER1_COLOURS[0].id).toBe(DEFAULT_LAYER_COLOURS.holes);
    expect(LAYER2_COLOURS[0].id).toBe(DEFAULT_LAYER_COLOURS.mesh);
  });

  it('offers only pairs that stay apart; the too-similar ones are disabled', () => {
    const blocked: string[] = [];
    for (const h of LAYER1_COLOURS)
      for (const m of LAYER2_COLOURS) {
        const ok = pairAllowed(h.id, m.id);
        expect(ok).toBe(pairDeltaE(h, m) >= MIN_PAIR_DELTA_E);
        if (!ok) blocked.push(`${h.id}+${m.id}`);
      }
    expect(blocked.sort()).toEqual(['amber+olive', 'magenta+blue', 'magenta+indigo', 'orange+olive']);
    expect(pairAllowed(DEFAULT_LAYER_COLOURS.holes, DEFAULT_LAYER_COLOURS.mesh)).toBe(true);
    // every colour has at least four partners
    for (const h of LAYER1_COLOURS) expect(LAYER2_COLOURS.filter((m) => pairAllowed(h.id, m.id)).length).toBeGreaterThanOrEqual(4);
    for (const m of LAYER2_COLOURS) expect(LAYER1_COLOURS.filter((h) => pairAllowed(h.id, m.id)).length).toBeGreaterThanOrEqual(4);
  });

  it('mix gives the opaque field colour (red at 55 % on the light wafer)', () => {
    expect(mix('#aa0000', '#fbf8f2', 0.55)).toBe('#ce706d');
  });
});

describe('saved choice', () => {
  const g = globalThis as { localStorage?: Storage };
  afterEach(() => delete g.localStorage);
  const fake = () => {
    const m = new Map<string, string>();
    g.localStorage = {
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => void m.set(k, v),
      removeItem: (k: string) => void m.delete(k),
    } as Storage;
    return m;
  };

  it('saves, loads, and forgets the default', () => {
    const m = fake();
    saveLayerColours({ holes: 'coral', mesh: 'blue' });
    expect(loadLayerColours()).toEqual({ holes: 'coral', mesh: 'blue' });
    saveLayerColours({ ...DEFAULT_LAYER_COLOURS });
    expect(m.has(LAYER_COLOURS_KEY)).toBe(false);
    expect(loadLayerColours()).toEqual(DEFAULT_LAYER_COLOURS);
  });

  it('falls back to the defaults for bad, blocked or unknown values', () => {
    const m = fake();
    for (const v of ['not json', '{"holes":"amber","mesh":"olive"}', '{"holes":"pink","mesh":"teal"}', '42']) {
      m.set(LAYER_COLOURS_KEY, v);
      expect(loadLayerColours(), v).toEqual(DEFAULT_LAYER_COLOURS);
    }
    g.localStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    } as unknown as Storage;
    expect(loadLayerColours()).toEqual(DEFAULT_LAYER_COLOURS);
    expect(() => saveLayerColours({ holes: 'coral', mesh: 'blue' })).not.toThrow();
  });
});
