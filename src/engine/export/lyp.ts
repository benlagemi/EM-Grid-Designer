// KLayout layer-properties file (.lyp). GDSII stores no colours; this file
// gives KLayout the colours chosen in the preview, the same patterns (holes
// dotted, mesh hatched) and readable layer names. Load it in KLayout with
// File > Load Layer Properties.
import { GDS_LAYERS, type LayerKey } from '../types.ts';

export interface LypColours {
  /** Layer 1 (film holes), #rrggbb. */
  holes: string;
  /** Layer 2 (mesh), #rrggbb. */
  mesh: string;
}

/** The default preview colours (light theme), like the KLayout scripts' red and teal. */
export const DEFAULT_LYP_COLOURS: LypColours = { holes: '#aa0000', mesh: '#2f8a85' };

/**
 * KLayout built-in stipple ("dither pattern") indices, checked in KLayout
 * 0.30.5: I2 = dotted (the Ruby scripts' viewer setting), I8 = right-hatched
 * ("/"), the direction of the preview hatch.
 */
export const LYP_PATTERN: Record<LayerKey, string> = { holes: 'I2', mesh: 'I8' };

export const LYP_NAMES: Record<LayerKey, string> = { holes: 'film holes', mesh: 'mesh' };

const HEX = /^#[0-9a-f]{6}$/i;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** One <properties> entry per layer in our GDSII (every layer the writer uses). */
export function layerPropertiesXml(colours: LypColours = DEFAULT_LYP_COLOURS): string {
  const entry = (key: LayerKey) => {
    const c = colours[key];
    if (!HEX.test(c)) throw new Error(`bad colour for ${key}: ${c}`);
    const { layer, datatype } = GDS_LAYERS[key];
    return [
      ' <properties>',
      `  <frame-color>${c.toLowerCase()}</frame-color>`,
      `  <fill-color>${c.toLowerCase()}</fill-color>`,
      '  <frame-brightness>0</frame-brightness>',
      '  <fill-brightness>0</fill-brightness>',
      `  <dither-pattern>${LYP_PATTERN[key]}</dither-pattern>`,
      '  <line-style/>',
      '  <valid>true</valid>',
      '  <visible>true</visible>',
      '  <transparent>false</transparent>',
      '  <width>1</width>',
      '  <marked>false</marked>',
      '  <xfill>false</xfill>',
      '  <animation>0</animation>',
      `  <name>${esc(`${layer}/${datatype} ${LYP_NAMES[key]}`)}</name>`,
      `  <source>${layer}/${datatype}@1</source>`,
      ' </properties>',
    ].join('\n');
  };
  const keys = Object.keys(GDS_LAYERS) as LayerKey[];
  return ['<?xml version="1.0" encoding="utf-8"?>', '<layer-properties>', ...keys.map(entry), ' <name/>', '</layer-properties>', ''].join('\n');
}
