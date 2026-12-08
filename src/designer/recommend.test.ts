import { describe, expect, it } from 'vitest';
import { QUESTIONS } from '../content/questionnaire.ts';
import { CANDIDATES } from '../content/recommendations.ts';
import { recommend, specFor, type Answers } from './recommend.ts';
import { validateSpec } from '../engine/spec.ts';
import { PROFILE } from '../config/profile.ts';

function allAnswerCombos(): Answers[] {
  let combos: Answers[] = [{}];
  for (const q of QUESTIONS) {
    combos = combos.flatMap((c) => q.options.map((o) => ({ ...c, [q.id]: o.id })));
  }
  return combos;
}

describe('questionnaire content', () => {
  it('every rule refers to existing questions and options', () => {
    const opts = new Map(QUESTIONS.map((q) => [q.id, new Set(q.options.map((o) => o.id))]));
    for (const c of CANDIDATES) {
      for (const r of c.rules) {
        expect(r.source.length, `${c.id}: every rule needs a source note`).toBeGreaterThan(10);
        for (const [q, ids] of Object.entries(r.when)) {
          expect(opts.has(q), `${c.id}: unknown question ${q}`).toBe(true);
          for (const id of ids) expect(opts.get(q)!.has(id), `${c.id}: unknown option ${q}=${id}`).toBe(true);
        }
      }
    }
  });

  it('every candidate is a valid design for the process profile', () => {
    for (const c of CANDIDATES) expect(validateSpec(specFor(c), PROFILE), c.id).toEqual([]);
    expect(new Set(CANDIDATES.map((c) => c.id)).size).toBe(CANDIDATES.length);
  });
});

describe('recommend()', () => {
  it('gives 2-3 distinct suggestions with reasons for every complete set of answers', () => {
    const combos = allAnswerCombos();
    expect(combos).toHaveLength(5 * 2 * 2 * 3 * 2);
    for (const a of combos) {
      const r = recommend(a, CANDIDATES);
      expect(r.length).toBeGreaterThanOrEqual(2);
      expect(r.length).toBeLessThanOrEqual(3);
      expect(new Set(r.map((x) => x.candidate.id)).size).toBe(r.length);
      expect(r[0].reasons.length, JSON.stringify(a)).toBeGreaterThan(0);
    }
  });

  it('works with no answers yet', () => {
    expect(recommend({}, CANDIDATES).length).toBeGreaterThanOrEqual(2);
  });

  it.each([
    [{ sample: 'soluble', temperature: 'cryo', cellsOnGrid: 'no', method: 'spa', clem: 'no' }, 'spa-200-r1213'],
    [{ sample: 'soluble', temperature: 'cryo', cellsOnGrid: 'no', method: 'tomo', clem: 'no' }, 'tomo-bars'],
    [{ sample: 'cells', temperature: 'cryo', cellsOnGrid: 'yes', method: 'tomo', clem: 'no' }, 'cells-100-r22'],
    [{ sample: 'soluble', temperature: 'rt', cellsOnGrid: 'no', method: 'screen', clem: 'no' }, 'negstain-400-continuous'],
  ])('top pick for %o is %s', (answers, id) => {
    expect(recommend(answers, CANDIDATES)[0].candidate.id).toBe(id);
  });

  it('suggests the CLEM design when CLEM is needed', () => {
    const r = recommend({ sample: 'cells', temperature: 'cryo', cellsOnGrid: 'yes', method: 'tomo', clem: 'yes' }, CANDIDATES);
    expect(r.map((x) => x.candidate.id)).toContain('clem-75-r22');
  });
});
