// Layer colours offered in the preview (and written to the KLayout .lyp).
// Each colour has a value for the light and the dark theme. Rules, checked
// by src/designer/layerColours.test.ts:
// - every colour has at least 3:1 contrast with the wafer and the canvas
//   background in its theme (WCAG non-text contrast);
// - a layer-1 / layer-2 pair is offered only if the two colours (and the
//   lighter layer-1 field colour, which lies under the mesh) differ by at
//   least MIN_PAIR_DELTA_E (CIELAB) in both themes. The patterns (mesh
//   hatched, holes dotted) stay, so colour is never the only cue.
// The defaults are the KLayout script colours (layer 1 red, layer 2 teal).
// REVIEW: names and values.

export interface LayerColour {
  id: string;
  name: string;
  light: string;
  dark: string;
}

export const LAYER1_COLOURS: LayerColour[] = [
  { id: 'red', name: 'Red', light: '#aa0000', dark: '#ff5a4f' },
  { id: 'coral', name: 'Coral', light: '#b8462e', dark: '#ff8a70' },
  { id: 'orange', name: 'Orange', light: '#a65400', dark: '#f29a45' },
  { id: 'amber', name: 'Amber', light: '#876400', dark: '#dcb445' },
  { id: 'rose', name: 'Rose', light: '#ad3466', dark: '#ff80ad' },
  { id: 'magenta', name: 'Magenta', light: '#963099', dark: '#dc7ae0' },
];

export const LAYER2_COLOURS: LayerColour[] = [
  { id: 'teal', name: 'Teal', light: '#2f8a85', dark: '#4fa8a4' },
  { id: 'blue', name: 'Blue', light: '#2f6aab', dark: '#6aa3e6' },
  { id: 'green', name: 'Green', light: '#3a7f3a', dark: '#6cbf6c' },
  { id: 'cyan', name: 'Cyan', light: '#1d7896', dark: '#4fbedf' },
  { id: 'indigo', name: 'Indigo', light: '#5552b0', dark: '#9b98ee' },
  { id: 'olive', name: 'Olive', light: '#68721c', dark: '#adb957' },
];

export const DEFAULT_LAYER_COLOURS = { holes: 'red', mesh: 'teal' };

/** Smallest CIELAB colour difference between the two layers (both themes). */
export const MIN_PAIR_DELTA_E = 40;

/** Theme surfaces the layers are drawn on, and the layer-1 field mix (opaque: colour at alpha over the wafer). Must match src/styles.css. */
export const THEME_SURFACES = {
  light: { wafer: '#fbf8f2', canvas: '#efe8da', fieldAlpha: 0.55, filmAlpha: 0.12 },
  dark: { wafer: '#1d232a', canvas: '#0c0f12', fieldAlpha: 0.5, filmAlpha: 0.16 },
} as const;

export const LAYER_COLOUR_TEXT = {
  pick: (layer: string) => `${layer} colour`,
  reset: 'Reset to default',
  tooSimilar: (other: string) => `Too similar to the other layer (${other})`,
};

// (i) for the .lyp download. REVIEW
export const LYP_INFO = [
  'GDSII stores only shapes and layer numbers, not colours. This KLayout layer-properties file sets the colours chosen in the preview, the patterns (holes dotted, mesh hatched) and the layer names.',
  'In KLayout, open the GDSII, then choose File > Load Layer Properties and pick this .lyp file.',
];
