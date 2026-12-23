import { describe, expect, it } from 'vitest';
import type { ProcessProfile } from '../engine/index.ts';
import profileJson from '../config/process-profile.json';
import { allowedLine } from './allowed.ts';

const p = profileJson as unknown as ProcessProfile;

describe('(i) allowed values follow the type (standing rule)', () => {
  it('each grid type lists only its own parameters', () => {
    expect(allowedLine('mesh', 'square', p)).toEqual(['Allowed: Custom pitch 20–1000 µm, bar 5–200 µm.']);
    expect(allowedLine('mesh', 'bars', p)[0]).toBe('Allowed: Slot 43–200 µm, bar 5–200 µm.');
    const radial = allowedLine('mesh', 'radial', p)[0];
    expect(radial).toContain('Ring spacing 60–600 µm');
    expect(radial).toContain('hub radius');
    expect(radial).not.toMatch(/slot|pitch/);
    expect(allowedLine('mesh', 'slot', p)[0]).toBe('Allowed: Length 100–2500 µm, width 100–2500 µm, the opening must fit inside the rim.');
    expect(allowedLine('mesh', 'hole', p)[0]).toBe('Allowed: Diameter 100–2500 µm, the opening must fit inside the rim.');
    expect(allowedLine('mesh', 'unknown', p)).toEqual([]);
  });

  it('each film type lists only its own parameters', () => {
    expect(allowedLine('film', 'round', p)[0]).toBe('Allowed: Hole diameter 0.5–50 µm, spacing 0.5–50 µm.');
    expect(allowedLine('film', 'square', p)[0]).toBe('Allowed: Hole side 0.5–50 µm, spacing 0.5–50 µm.');
    expect(allowedLine('film', 'bare', p)[0]).toBe('Allowed: Opening offset −20 to 20 µm.');
    expect(allowedLine('film', 'elongated', p)[0]).toBe('Allowed: Hole width 0.5–50 µm, length 1–100 µm, pitch x and y 1–200 µm.');
    expect(allowedLine('film', 'continuous', p)).toEqual([]);
  });
});
