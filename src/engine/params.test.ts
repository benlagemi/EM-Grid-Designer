import { describe, expect, it } from 'vitest';
import {
  defaultFilm,
  defaultMesh,
  filmControls,
  filmParams,
  fitFilmToMesh,
  defaultFilmTypeFor,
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
const MESH_TYPES: MeshType[] = ['square', 'hex', 'bars', 'radial', 'slot', 'hole'];
const FILM_TYPES: FilmType[] = ['round', 'square', 'slots', 'bare', 'continuous'];

/** The spec field each control edits (null: a preset picker that sets several fields). */
const FIELD: Record<ControlId, string | null> = {
  'mesh-size': 'pitch',
  'equivalent-mesh': 'pitch',
  'bar-preset': null,
  slot: 'slot',
  bar: 'bar',
  'ring-spacing': 'ringSpacing',
  'hub-radius': 'hubRadius',
  'slot-grid-preset': null,
  'opening-length': 'length',
  'opening-width': 'width',
  'hole-grid-preset': null,
  'opening-diameter': 'diameter',
  'hole-diameter': 'diameter',
  'hole-side': 'side',
  'hole-spacing': 'spacing',
  lattice: 'lattice',
  'film-slot-preset': null,
  'film-slot-width': 'width',
  'film-slot-length': 'length',
  'film-slot-pitch-x': 'pitchX',
  'film-slot-pitch-y': 'pitchY',
  'slot-lattice': 'lattice',
  'clear-center': 'clearCenter',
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
    // With a square mesh every film control appears (the hole-free centre too).
    expect(editedFields(filmControls(f, defaultMesh('square')))).toEqual(ownKeys(f));
    const s = defaultSpec();
    s.designs[0].film = f;
    expect(validateSpec(s, profile)).toEqual([]);
  });

  it('type-specific controls appear for one type only', () => {
    const owners = new Map<ControlId, string[]>();
    for (const t of MESH_TYPES) for (const c of meshControls(defaultMesh(t))) owners.set(c, [...(owners.get(c) ?? []), t]);
    for (const t of FILM_TYPES) for (const c of filmControls(defaultFilm(t), defaultMesh('square'))) owners.set(c, [...(owners.get(c) ?? []), t]);
    for (const [c, types] of owners) {
      if (['bar', 'lattice', 'hole-spacing', 'clear-center'].includes(c)) continue; // shared on purpose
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
    expect(filmParams(defaultFilm('slots')).map((p) => p.label).join(' ')).toMatch(/slot width.*slot length.*pitch x.*pitch y/);
    const clear = { ...defaultFilm('slots'), clearCenter: 35 } as const;
    expect(filmParams(clear, defaultMesh('hex')).at(-1)?.label).toBe('hole-free window centre (hexagon across flats)');
    expect(filmParams(clear, defaultMesh('square')).at(-1)?.label).toBe('hole-free window centre (square side)');
  });

  it('the hole-free centre shows only on square and hexagonal meshes and is cleared elsewhere', () => {
    const f = { ...defaultFilm('round'), clearCenter: 30 } as const;
    for (const t of MESH_TYPES) {
      const has = filmControls(f, defaultMesh(t)).includes('clear-center');
      expect(has, t).toBe(t === 'square' || t === 'hex');
      const fitted = fitFilmToMesh(f, defaultMesh(t));
      expect(fitted.type === 'round' && fitted.clearCenter, t).toBe(has ? 30 : 0);
    }
    const s = defaultSpec();
    s.designs[0].grid.mesh = defaultMesh('radial');
    s.designs[0].film = f;
    expect(validateSpec(s, profile).map((i) => i.path)).toContain('designs.0.film.clearCenter');
  });

  it('slot and hole grids start with a bare film; the other grids keep the film', () => {
    for (const t of MESH_TYPES) expect(defaultFilmTypeFor(t), t).toBe(t === 'slot' || t === 'hole' ? 'bare' : null);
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

describe('slot and hole grid catalog presets', () => {
  it('every preset is valid on the default grid and fits inside the rim', async () => {
    const { SLOT_GRID_PRESETS, HOLE_GRID_PRESETS } = await import('../content/mesh-presets.ts');
    expect(SLOT_GRID_PRESETS.map((p) => [p.length, p.width])).toEqual([[2000, 1000], [2000, 600]]);
    expect(HOLE_GRID_PRESETS).toEqual([600, 1000, 1500, 2000]);
    for (const p of SLOT_GRID_PRESETS) {
      const s = defaultSpec();
      s.designs[0].grid.mesh = { type: 'slot', length: p.length, width: p.width };
      expect(validateSpec(s, profile), p.code).toEqual([]);
    }
    for (const d of HOLE_GRID_PRESETS) {
      const s = defaultSpec();
      s.designs[0].grid.mesh = { type: 'hole', diameter: d };
      expect(validateSpec(s, profile), String(d)).toEqual([]);
    }
    expect(defaultMesh('slot')).toEqual({ type: 'slot', length: 2000, width: 1000 });
  });

  it('an opening that reaches into the rim is refused', () => {
    const s = defaultSpec();
    s.designs[0].grid.rimWidth = 300; // mesh radius 1204.5 µm
    s.designs[0].grid.mesh = { type: 'hole', diameter: 2450 };
    expect(validateSpec(s, profile).map((i) => i.path)).toEqual(['designs.0.grid.mesh.diameter']);
    s.designs[0].grid.rimWidth = 215; // mesh radius 1289.5 µm
    s.designs[0].grid.mesh = { type: 'slot', length: 2400, width: 1200 };
    expect(validateSpec(s, profile).map((i) => i.path)).toEqual(['designs.0.grid.mesh.length']);
  });

  it('film slot presets are the mask 1 patterns and are valid', async () => {
    const { FILM_SLOT_PRESETS } = await import('../content/mesh-presets.ts');
    expect(FILM_SLOT_PRESETS.map((p) => [p.width, p.length, p.pitchX, p.pitchY])).toEqual([[2, 6, 5, 9], [2, 8, 5, 11]]);
    for (const p of FILM_SLOT_PRESETS) {
      const s = defaultSpec();
      s.designs[0].film = { type: 'slots', width: p.width, length: p.length, pitchX: p.pitchX, pitchY: p.pitchY, lattice: 'offset', clearCenter: 0 };
      expect(validateSpec(s, profile), p.label).toEqual([]);
    }
  });
});
