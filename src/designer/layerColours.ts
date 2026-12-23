// Layer colour choice: colour maths, the pair rule, localStorage and applying
// the colours as CSS variables (the preview reads them from CSS).
import { useLayoutEffect, useState } from 'react';
import {
  DEFAULT_LAYER_COLOURS,
  LAYER1_COLOURS,
  LAYER2_COLOURS,
  MIN_PAIR_DELTA_E,
  THEME_SURFACES,
  type LayerColour,
} from '../content/layer-colours.ts';

export interface LayerColourChoice {
  holes: string;
  mesh: string;
}

export const LAYER_COLOURS_KEY = 'em-grid-layer-colours';

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);

export function luminance(h: string): number {
  const [r, g, b] = rgb(h).map(lin);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string): number {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => p - q);
  return (y + 0.05) / (x + 0.05);
}

function lab(h: string): [number, number, number] {
  const [r, g, b] = rgb(h).map(lin);
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const X = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const Y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const Z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * Y - 16, 500 * (X - Y), 200 * (Y - Z)];
}

/** CIE76 colour difference. */
export function deltaE(a: string, b: string): number {
  const p = lab(a);
  const q = lab(b);
  return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
}

/** Opaque mix: colour a at alpha t over b. */
export function mix(a: string, b: string, t: number): string {
  const p = rgb(a);
  const q = rgb(b);
  return '#' + p.map((x, k) => Math.round(t * x + (1 - t) * q[k]).toString(16).padStart(2, '0')).join('');
}

export const layer1 = (id: string) => LAYER1_COLOURS.find((c) => c.id === id);
export const layer2 = (id: string) => LAYER2_COLOURS.find((c) => c.id === id);

/** Smallest difference between the layers in either theme, incl. the layer-1 field under the mesh. */
export function pairDeltaE(holes: LayerColour, mesh: LayerColour): number {
  return Math.min(
    ...(['light', 'dark'] as const).flatMap((t) => {
      const s = THEME_SURFACES[t];
      return [deltaE(holes[t], mesh[t]), deltaE(mix(holes[t], s.wafer, s.fieldAlpha), mesh[t])];
    }),
  );
}

export function pairAllowed(holes: string, mesh: string): boolean {
  const h = layer1(holes);
  const m = layer2(mesh);
  return !!h && !!m && pairDeltaE(h, m) >= MIN_PAIR_DELTA_E;
}

export function loadLayerColours(): LayerColourChoice {
  try {
    const v = JSON.parse(localStorage.getItem(LAYER_COLOURS_KEY) ?? 'null');
    if (v && typeof v.holes === 'string' && typeof v.mesh === 'string' && pairAllowed(v.holes, v.mesh)) return { holes: v.holes, mesh: v.mesh };
  } catch {
    // storage blocked or bad value: defaults
  }
  return { ...DEFAULT_LAYER_COLOURS };
}

export function saveLayerColours(c: LayerColourChoice) {
  try {
    if (c.holes === DEFAULT_LAYER_COLOURS.holes && c.mesh === DEFAULT_LAYER_COLOURS.mesh) localStorage.removeItem(LAYER_COLOURS_KEY);
    else localStorage.setItem(LAYER_COLOURS_KEY, JSON.stringify(c));
  } catch {
    // Not saved: the choice lasts until the page is reloaded.
  }
}

const rgba = (h: string, a: number) => `rgba(${rgb(h).join(', ')}, ${a})`;

/** CSS that overrides the layer variables of both themes (higher specificity than :root and :root[data-theme='dark'] in styles.css). */
export function layerColourCss(c: LayerColourChoice): string {
  const h = layer1(c.holes) ?? layer1(DEFAULT_LAYER_COLOURS.holes)!;
  const m = layer2(c.mesh) ?? layer2(DEFAULT_LAYER_COLOURS.mesh)!;
  const block = (t: 'light' | 'dark') => {
    const s = THEME_SURFACES[t];
    return (
      `--layer-holes: ${h[t]}; --layer-film: ${rgba(h[t], s.filmAlpha)}; ` +
      `--layer-field: ${mix(h[t], s.wafer, s.fieldAlpha)}; --layer-mesh: ${m[t]};`
    );
  };
  return `html:root { ${block('light')} }\nhtml:root[data-theme='dark'] { ${block('dark')} }\n`;
}

/** Applies the colours; data-layer-colours tells the preview to redraw. */
export function applyLayerColours(c: LayerColourChoice) {
  let el = document.getElementById('layer-colours') as HTMLStyleElement | null;
  if (!el) {
    el = document.createElement('style');
    el.id = 'layer-colours';
    document.head.appendChild(el);
  }
  el.textContent = layerColourCss(c);
  document.documentElement.dataset.layerColours = `${c.holes}.${c.mesh}`;
}

/** Hex colours for the KLayout .lyp: the light-theme values (KLayout's default background is light). */
export function lypColours(c: LayerColourChoice): { holes: string; mesh: string } {
  return { holes: (layer1(c.holes) ?? LAYER1_COLOURS[0]).light, mesh: (layer2(c.mesh) ?? LAYER2_COLOURS[0]).light };
}

/** The current choice, saved and applied on every change. */
export function useLayerColours(): [LayerColourChoice, (c: LayerColourChoice) => void] {
  const [c, set] = useState<LayerColourChoice>(loadLayerColours);
  useLayoutEffect(() => applyLayerColours(c), [c]);
  const update = (next: LayerColourChoice) => {
    if (!pairAllowed(next.holes, next.mesh)) return;
    saveLayerColours(next);
    set(next);
  };
  return [c, update];
}
