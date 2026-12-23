import { afterEach, describe, expect, it } from 'vitest';
import { buildDesign, defaultSpec, runChecks } from '../engine/index.ts';
import type { ProcessProfile } from '../engine/index.ts';
import profileJson from '../config/process-profile.json';
import { initialRoute, routeFromHash, setLastFabrication } from './fabrication.ts';
import * as pages from '../content/pages.ts';
import * as sections from '../content/sections.ts';
import { FILM_TYPES, GRID_TYPES } from '../content/catalog.ts';
import { PROTOCOL } from '../content/protocol.ts';

const profile = profileJson as unknown as ProcessProfile;
const strings = (v: unknown): string[] =>
  typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [];

describe('fabrication route', () => {
  afterEach(() => setLastFabrication('photomask'));

  it('reads ?route= from the protocol link', () => {
    expect(routeFromHash('#/protocol?route=maskless')).toBe('maskless');
    expect(routeFromHash('#/protocol?route=photomask')).toBe('photomask');
    expect(routeFromHash('#/protocol')).toBeNull();
    expect(routeFromHash('#/protocol?route=mla')).toBeNull();
  });

  it('the protocol opens on the query route, else the Designer choice, else photomask', () => {
    expect(initialRoute('#/protocol')).toBe('photomask');
    setLastFabrication('maskless');
    expect(initialRoute('#/protocol')).toBe('maskless');
    expect(initialRoute('#/protocol?route=photomask')).toBe('photomask');
  });

  it('user-facing texts use generic route names (no MLA / MA6 outside the protocol recipe)', () => {
    const r = buildDesign(defaultSpec(), profile);
    const texts = [
      ...strings(pages),
      ...sections.gridSectionInfo(profile),
      ...sections.filmSectionInfo(profile),
      ...sections.waferSectionInfo(profile),
      ...sections.fabricationInfo(),
      ...sections.maskPlateInfo(profile, 'photomask'),
      ...sections.maskPlateInfo(profile, 'maskless'),
      ...strings(sections.FABRICATION_LABELS),
      ...strings(GRID_TYPES),
      ...strings(FILM_TYPES),
      ...strings(PROTOCOL.routes),
      ...runChecks(defaultSpec(), profile, r).flatMap((c) => [c.label, c.detail]),
      profile.name,
    ];
    for (const t of texts) expect(t).not.toMatch(/\bMLA\b|MA6/);
    const warn = runChecks(defaultSpec(), profile, r).find((c) => c.id === 'profile')!;
    expect(`${warn.label}. ${warn.detail}`).toBe('Process limits are placeholders. Set your own limits before fabricating.');
  });
});
