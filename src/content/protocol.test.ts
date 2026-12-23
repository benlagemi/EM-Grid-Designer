import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PROTOCOL, STEPS, isExposure, tbcItems } from './protocol.ts';

const reviewList = readFileSync(new URL('../../docs/REVIEW-LIST.md', import.meta.url), 'utf8');
const strings = (v: unknown): string[] =>
  typeof v === 'string' ? [v] : v && typeof v === 'object' ? Object.values(v).flatMap(strings) : [];
const allStrings = strings({ PROTOCOL, STEPS });

describe('fabrication protocol', () => {
  it('every step has a title, a general description and a recipe', () => {
    expect(STEPS.length).toBe(7);
    for (const s of STEPS) {
      expect(s.title.trim(), s.id).not.toBe('');
      expect(s.text.trim(), s.id).not.toBe('');
      expect(s.recipe.length, s.id).toBeGreaterThan(0);
    }
    expect(new Set(STEPS.map((s) => s.id)).size).toBe(STEPS.length);
  });

  it('both exposure steps have a photomask and a maskless tab', () => {
    const exposures = STEPS.flatMap((s) => s.recipe.filter(isExposure).map((i) => ({ id: s.id, e: i.exposure })));
    expect(exposures.map((x) => x.id)).toEqual(['layer1-litho', 'layer2-litho']);
    for (const { id, e } of exposures) {
      expect(e.photomask.rows.length, id).toBeGreaterThan(0);
      expect(e.photomask.notes.join(' '), id).toMatch(/MA6.*calibrate/is);
      expect(e.maskless.notes.join(' '), id).toMatch(/not yet established/i);
    }
  });

  it('has no [placeholders] left and no HF handling steps, only the safety box', () => {
    for (const t of allStrings) expect(t).not.toMatch(/\[[^\]]*\]/);
    expect(allStrings.length).toBeGreaterThan(100);
    const release = STEPS.find((s) => s.id === 'release')!;
    expect(release.safety).toMatch(/HF is extremely hazardous/);
    expect(release.safety).toMatch(/institution’s HF safety procedures/);
  });

  it('every "to be confirmed" item is listed in docs/REVIEW-LIST.md', () => {
    const items = tbcItems();
    expect(items.length).toBeGreaterThan(0);
    expect(new Set(items).size).toBe(items.length);
    for (const t of items) expect(reviewList, t).toContain(t);
    expect(reviewList).toContain('Maskless (MLA) exposure parameters');
  });
});
