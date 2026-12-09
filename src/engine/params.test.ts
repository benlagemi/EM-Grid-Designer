import { describe, expect, it } from 'vitest';
import {
  defaultFilm,
  defaultMesh,
  filmControls,
  filmParams,
  meshControls,
  meshParams,
  ownKeys,
  type ControlId,
  type FilmType,
  type MeshType,
} from './params.ts';
import { defaultSpec, validateSpec } from './spec.ts';
import type { ProcessProfile } from './profile.ts';
import profileJson from '../config/process-profile.json';

const profile = profileJson as unknown as ProcessProfile;

// Keep in step with the spec types: every grid and film type the engine knows.
const MESH_TYPES: MeshType[] = ['square', 'hex', 'bars', 'radial'];
const FILM_TYPES: FilmType[] = ['round', 'square', 'bare', 'continuous'];

/** The spec field each control edits (null: a preset picker that sets several fields). */
const FIELD: Record<ControlId, string | null> = {
  'mesh-size': 'pitch',
  'equivalent-mesh': 'pitch',
  'bar-preset': null,
  slot: 'slot',
  bar: 'bar',
  'ring-spacing': 'ringSpacing',
  'hub-radius': 'hubRadius',
  'hole-diameter': 'diameter',
  'hole-side': 'side',
  'hole-spacing': 'spacing',
  lattice: 'lattice',
  'opening-offset': 'openingOffset',
};

function editedFields(controls: ControlId[]): string[] {
  return [...new Set(controls.map((c) => FIELD[c]).filter((f): f is string => f !== null))].sort();
}

describe('standing rule: each type shows only its own parameters', () => {
  it.each(MESH_TYPES)('grid type %s: controls edit exactly its own fields; defaults are valid', (t) => {
    const m = defaultMesh(t);
    expect(m.type).toBe(t);
    expect(editedFields(meshControls(m))).toEqual(ownKeys(m));
    const s = defaultSpec();
    s.designs[0].grid.mesh = m;
    expect(validateSpec(s, profile)).toEqual([]);
    const keys = meshParams(m).map((p) => p.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it.each(FILM_TYPES)('film type %s: controls edit exactly its own fields; defaults are valid', (t) => {
    const f = defaultFilm(t);
    expect(f.type).toBe(t);
    expect(editedFields(filmControls(f))).toEqual(ownKeys(f));
    const s = defaultSpec();
    s.designs[0].film = f;
    expect(validateSpec(s, profile)).toEqual([]);
  });

  it('type-specific controls appear for one type only', () => {
    const owners = new Map<ControlId, string[]>();
    for (const t of MESH_TYPES) for (const c of meshControls(defaultMesh(t))) owners.set(c, [...(owners.get(c) ?? []), t]);
    for (const t of FILM_TYPES) for (const c of filmControls(defaultFilm(t))) owners.set(c, [...(owners.get(c) ?? []), t]);
    for (const [c, types] of owners) {
      if (c === 'bar' || c === 'lattice' || c === 'hole-spacing') continue; // shared on purpose
      expect(types, c).toHaveLength(1);
    }
  });

  it('switching types starts from that type only (no stale fields)', () => {
    for (const a of MESH_TYPES) {
      for (const b of MESH_TYPES) {
        if (a === b) continue;
        const next = defaultMesh(b);
        for (const k of ownKeys(defaultMesh(a))) {
          if (!ownKeys(next).includes(k)) expect(k in next, `${a} -> ${b}: ${k}`).toBe(false);
        }
      }
    }
  });

  it('manifest/methods names describe each film type in its own words', () => {
    expect(filmParams(defaultFilm('round')).map((p) => p.label).join(' ')).toContain('diameter');
    expect(filmParams(defaultFilm('continuous'))).toEqual([]);
  });
});

describe('parallel bar catalog presets', () => {
  it('R100 / R200 / R300 have pitch = slot + bar, pass the checks, and R200 is the default', async () => {
    const { BAR_PRESETS, DEFAULT_BAR_PRESET } = await import('../content/mesh-presets.ts');
    expect(BAR_PRESETS.map((p) => p.code)).toEqual(['R100', 'R200', 'R300']);
    for (const p of BAR_PRESETS) {
      expect(p.slot + p.bar, p.code).toBe(p.pitch);
      const s = defaultSpec();
      s.designs[0].grid.mesh = { type: 'bars', slot: p.slot, bar: p.bar };
      expect(validateSpec(s, profile), p.code).toEqual([]);
    }
    expect(defaultMesh('bars')).toEqual({ type: 'bars', slot: DEFAULT_BAR_PRESET.slot, bar: DEFAULT_BAR_PRESET.bar });
    expect(DEFAULT_BAR_PRESET.code).toBe('R200');
  });

  it('slot limit is 43–200 µm', () => {
    expect(profile.limits.slotWidth).toEqual({ min: 43, max: 200 });
  });
});
