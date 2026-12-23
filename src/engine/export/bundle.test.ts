import { describe, expect, it } from 'vitest';
import { buildDesign } from '../build.ts';
import { defaultDesign, defaultSpec, loadSpec } from '../spec.ts';
import type { ProcessProfile } from '../profile.ts';
import profileJson from '../../config/process-profile.json';
import { bundleFiles, bundleZip, manifestCsv, methodsText, specJson } from './bundle.ts';
import { crc32, makeZip } from './zip.ts';

const profile = profileJson as unknown as ProcessProfile;

function threeDesigns() {
  const s = defaultSpec();
  s.name = 'Test wafer';
  s.designs = [defaultDesign('Square'), defaultDesign('Hex'), defaultDesign('Bars')];
  s.designs[1].grid.mesh = { type: 'hex', pitch: 59, bar: 9 };
  s.designs[2].grid.mesh = { type: 'bars', bar: 40, slot: 85 };
  s.designs[2].film = { type: 'continuous' };
  return s;
}

describe('manifest CSV', () => {
  const spec = threeDesigns();
  const r = buildDesign(spec, profile);
  const lines = manifestCsv(spec, r).trim().split('\n');
  const header = lines[0].split(',');
  const rows = lines.slice(1).map((l) => l.split(','));
  const col = (name: string) => header.indexOf(name);

  it('has one row per placed grid with id, position, sector and design', () => {
    expect(rows).toHaveLength(r.wafer.sites.length);
    expect(header.slice(0, 9)).toEqual(['id', 'design', 'sector', 'x_um', 'y_um', 'lattice_i', 'lattice_j', 'bridges', 'spokes']);
    expect(rows[0][col('id')]).toBe('G001');
    expect(new Set(rows.map((x) => x[col('sector')]))).toEqual(new Set(['A', 'B', 'C']));
  });

  it('fills only the parameters of each row\'s own types', () => {
    const square = rows.find((x) => x[col('mesh_type')] === 'square')!;
    const bars = rows.find((x) => x[col('mesh_type')] === 'bars')!;
    expect(square[col('mesh_pitch_um')]).toBe('125');
    expect(square[col('mesh_slot_um')]).toBe('');
    expect(bars[col('mesh_slot_um')]).toBe('85');
    expect(bars[col('mesh_window_um')]).toBe('');
    expect(bars[col('film_type')]).toBe('continuous');
    expect(bars[col('film_hole_diameter_um')]).toBe('');
  });

  it('counts bridges and spokes per grid (each bridge holds two grids)', () => {
    const b = rows.reduce((a, x) => a + Number(x[col('bridges')]), 0);
    const s = rows.reduce((a, x) => a + Number(x[col('spokes')]), 0);
    expect(b).toBe(2 * r.struts!.bridges);
    expect(s).toBe(r.struts!.spokes);
  });
  it('names the fabrication route on every row', () => {
    expect(header[header.length - 1]).toBe('fabrication');
    expect(new Set(rows.map((x) => x[col('fabrication')]))).toEqual(new Set(['photomask']));
  });
});

describe('spec JSON and methods text', () => {
  it('the spec JSON loads back unchanged', () => {
    const spec = threeDesigns();
    expect(loadSpec(JSON.parse(specJson(spec)))).toEqual(spec);
  });

  it('the methods paragraph names every dimension', () => {
    const spec = defaultSpec();
    const t = methodsText(spec, profile, buildDesign(spec, profile));
    for (const s of ['3009 µm', '215 µm', 'pitch 125 µm', 'bar width 40 µm', 'hole diameter 2 µm', 'edge-to-edge spacing 1 µm', '3440 µm', '596 grids', 'TECHNION'])
      expect(t, s).toContain(s);
  });

  it('the methods paragraph names the chosen route', () => {
    const spec = defaultSpec();
    const r = buildDesign(spec, profile);
    const photo = methodsText(spec, profile, r, 'https://example.org/site/');
    expect(photo).toContain('photolithography with photomasks on a mask aligner');
    expect(photo).toContain('#/protocol?route=photomask');
    expect(photo).toContain('The plates are labelled');
    const mask = methodsText({ ...spec, fabrication: 'maskless' }, profile, r, 'https://example.org/site/');
    expect(mask).toContain('maskless (direct-write) UV lithography');
    expect(mask).toContain('#/protocol?route=maskless');
    expect(mask).not.toContain('photomask');
    expect(mask).toContain('The layers are labelled');
    for (const t of [photo, mask]) expect(t).not.toMatch(/\bMLA\b|MA6/);
  });

  it('the process sentence links the protocol and is marked to adapt', () => {
    const spec = defaultSpec();
    const t = methodsText(spec, profile, buildDesign(spec, profile), 'https://example.org/site/');
    expect(t).toContain('[Adapt to your process:] Both layers were patterned');
    expect(t).toContain('https://example.org/site/#/protocol');
    expect(t).not.toContain('to be added');
  });
});

describe('zip', () => {
  it('CRC-32 matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('stores every bundle file with its name, size and CRC', () => {
    const spec = defaultSpec();
    const files = bundleFiles(spec, profile, buildDesign(spec, profile), 'test');
    const zip = bundleZip(files);
    const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
    let pos = 0;
    const dec = new TextDecoder();
    for (const f of files) {
      expect(v.getUint32(pos, true)).toBe(0x04034b50);
      const crc = v.getUint32(pos + 14, true);
      const size = v.getUint32(pos + 18, true);
      const nameLen = v.getUint16(pos + 26, true);
      const name = dec.decode(zip.subarray(pos + 30, pos + 30 + nameLen));
      const data = zip.subarray(pos + 30 + nameLen, pos + 30 + nameLen + size);
      expect(name).toBe(f.name);
      expect(size).toBe(f.data.length);
      expect(crc).toBe(crc32(f.data));
      expect(data).toEqual(f.data);
      pos += 30 + nameLen + size;
    }
    expect(files.map((f) => f.name)).toEqual(['test.gds', 'test_grids.csv', 'test.json', 'test_methods.txt', 'test.lyp']);
    // end-of-central-directory record with the entry count
    const eocd = zip.length - 22;
    expect(v.getUint32(eocd, true)).toBe(0x06054b50);
    expect(v.getUint16(eocd + 10, true)).toBe(files.length);
  });

  it('an empty zip is valid', () => {
    expect(makeZip([]).length).toBe(22);
  });
});
