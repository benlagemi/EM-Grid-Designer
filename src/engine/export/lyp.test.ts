import { describe, expect, it } from 'vitest';
import { DEFAULT_LYP_COLOURS, LYP_PATTERN, layerPropertiesXml } from './lyp.ts';
import { GDS_LAYERS } from '../types.ts';

describe('KLayout layer properties (.lyp)', () => {
  it('has one entry per GDSII layer with colour, pattern, name and source', () => {
    const x = layerPropertiesXml({ holes: '#B8462E', mesh: '#2f6aab' });
    expect(x.startsWith('<?xml version="1.0" encoding="utf-8"?>\n<layer-properties>')).toBe(true);
    expect(x.match(/<properties>/g)!.length).toBe(Object.keys(GDS_LAYERS).length);
    expect(x).toContain('<fill-color>#b8462e</fill-color>');
    expect(x).toContain('<frame-color>#2f6aab</frame-color>');
    expect(x).toContain('<source>1/0@1</source>');
    expect(x).toContain('<source>2/0@1</source>');
    expect(x).toContain('<name>1/0 film holes</name>');
    expect(x).toContain('<name>2/0 mesh</name>');
    expect(x).toContain(`<dither-pattern>${LYP_PATTERN.holes}</dither-pattern>`);
    expect(x).toContain(`<dither-pattern>${LYP_PATTERN.mesh}</dither-pattern>`);
    expect(x.trim().endsWith('</layer-properties>')).toBe(true);
  });

  it('defaults to the preview defaults and rejects bad colours', () => {
    expect(layerPropertiesXml()).toContain(`<fill-color>${DEFAULT_LYP_COLOURS.holes}</fill-color>`);
    expect(() => layerPropertiesXml({ holes: 'red', mesh: '#000000' })).toThrow(/bad colour/);
  });
});
