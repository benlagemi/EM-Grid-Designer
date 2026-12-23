import { describe, expect, it } from 'vitest';
import { QUESTIONS, UNSURE } from '../content/questionnaire.ts';
import { CANDIDATES } from '../content/recommendations.ts';
import { pruneAnswers, recommend, specFor, visibleQuestions, type Answers } from './recommend.ts';
import { validateSpec } from '../engine/spec.ts';
import { PROFILE } from '../config/profile.ts';

/** Every complete set of answers along the questions that are actually shown (follow-ups only on their branch). */
function allAnswerCombos(): Answers[] {
  let combos: Answers[] = [{}];
  for (const q of QUESTIONS) {
    combos = combos.flatMap((c) => (visibleQuestions(c).includes(q) ? q.options.map((o) => ({ ...c, [q.id]: o.id })) : [c]));
  }
  return combos;
}

const ids = (a: Answers) => recommend(a, CANDIDATES).map((r) => r.candidate.id);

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
    for (const q of QUESTIONS) {
      for (const [p, ids] of Object.entries(q.showIf ?? {})) {
        expect(QUESTIONS.findIndex((x) => x.id === p), `${q.id} depends on an earlier question`).toBeLessThan(QUESTIONS.indexOf(q));
        for (const id of ids) expect(opts.get(p)!.has(id)).toBe(true);
      }
    }
  });

  it('"Not sure" never excludes a design: no negative rule lists it', () => {
    for (const c of CANDIDATES) {
      for (const r of c.rules) {
        if (r.points < 0) expect(Object.values(r.when).flat(), c.id).not.toContain(UNSURE);
      }
    }
  });

  it('every question offers "Not sure" except the yes/no cell follow-ups', () => {
    const without = QUESTIONS.filter((q) => !q.options.some((o) => o.id === UNSURE)).map((q) => q.id);
    expect(without).toEqual(['cellsOnGrid', 'cellControl']);
  });

  it('every candidate is a valid design for the process profile (names become ASCII plate labels)', () => {
    expect(specFor(CANDIDATES.find((c) => c.id === 'cells-elongated-200')!).name).toBe('200 mesh, 2 x 8 um elongated holes');
    for (const c of CANDIDATES) expect(validateSpec(specFor(c), PROFILE), c.id).toEqual([]);
    expect(new Set(CANDIDATES.map((c) => c.id)).size).toBe(CANDIDATES.length);
  });
});

describe('conditional questions', () => {
  it('asks about cells on the grid only for whole cells, and the two follow-ups only when they grow on it', () => {
    const shown = (a: Answers) => visibleQuestions(a).map((q) => q.id);
    expect(shown({})).toEqual(['sample', 'temperature', 'method', 'clem']);
    expect(shown({ sample: 'tissue' })).not.toContain('cellsOnGrid');
    expect(shown({ sample: 'cells' })).toEqual(['sample', 'cellsOnGrid', 'temperature', 'method', 'clem']);
    expect(shown({ sample: 'cells', cellsOnGrid: 'no' })).not.toContain('fib');
    expect(shown({ sample: 'cells', cellsOnGrid: 'yes' })).toEqual(['sample', 'cellsOnGrid', 'fib', 'cellControl', 'temperature', 'method', 'clem']);
  });

  it('answers to questions that disappear are dropped (and never score)', () => {
    const a: Answers = { sample: 'cells', cellsOnGrid: 'yes', fib: 'yes', cellControl: 'yes', temperature: 'cryo' };
    expect(pruneAnswers({ ...a, sample: 'soluble' })).toEqual({ sample: 'soluble', temperature: 'cryo' });
    expect(pruneAnswers({ ...a, cellsOnGrid: 'no' })).toEqual({ sample: 'cells', cellsOnGrid: 'no', temperature: 'cryo' });
    expect(ids({ ...a, sample: 'soluble' })).toEqual(ids({ sample: 'soluble', temperature: 'cryo' }));
  });
});

describe('recommend()', () => {
  it('gives 2-3 distinct, valid suggestions with reasons for every answer combination', () => {
    const combos = allAnswerCombos();
    // sample (5 without cells) x temperature 3 x method 4 x clem 3, plus cells: no (1) or yes (fib 3 x control 2)
    expect(combos).toHaveLength((5 + 1 + 3 * 2) * 3 * 4 * 3);
    for (const a of combos) {
      const r = recommend(a, CANDIDATES);
      expect(r.length).toBeGreaterThanOrEqual(2);
      expect(r.length).toBeLessThanOrEqual(3);
      expect(new Set(r.map((x) => x.candidate.id)).size).toBe(r.length);
      expect(r[0].reasons.length, JSON.stringify(a)).toBeGreaterThan(0);
      for (const x of r) expect(validateSpec(specFor(x.candidate), PROFILE)).toEqual([]);
    }
  });

  it('works with no answers yet and with "Not sure" everywhere', () => {
    expect(recommend({}, CANDIDATES).length).toBeGreaterThanOrEqual(2);
    const unsure = recommend({ sample: UNSURE, temperature: UNSURE, method: UNSURE, clem: UNSURE }, CANDIDATES);
    expect(unsure[0].candidate.id).toBe('spa-200-r21');
  });

  it('"Not sure" about the temperature behaves like cryo (the safe default)', () => {
    const base = { sample: 'soluble', method: 'spa', clem: 'no' };
    expect(ids({ ...base, temperature: UNSURE })).toEqual(ids({ ...base, temperature: 'cryo' }));
  });

  it.each([
    [{ sample: 'soluble', temperature: 'cryo', method: 'spa', clem: 'no' }, 'spa-200-r1213'],
    [{ sample: 'soluble', temperature: 'cryo', method: 'tomo', clem: 'no' }, 'tomo-bars'],
    [{ sample: 'cells', cellsOnGrid: 'yes', fib: 'no', cellControl: 'no', temperature: 'cryo', method: 'tomo', clem: 'no' }, 'cells-100-r22'],
    [{ sample: 'cells', cellsOnGrid: 'yes', fib: 'yes', cellControl: 'no', temperature: 'cryo', method: 'tomo', clem: 'no' }, 'spa-200-r21'],
    [{ sample: 'cells', cellsOnGrid: 'yes', fib: 'no', cellControl: 'yes', temperature: 'cryo', method: 'tomo', clem: 'no' }, 'cells-elongated-hex'],
    [{ sample: 'soluble', temperature: 'rt', method: 'screen', clem: 'no' }, 'negstain-400-continuous'],
    [{ sample: 'tissue', temperature: 'rt', method: 'screen', clem: 'no' }, 'sections-slot'],
  ])('top pick for %o is %s', (answers, id) => {
    expect(ids(answers)[0]).toBe(id);
  });

  it('tissue or resin sections at room temperature get the slot grid and the hole grid, both bare', () => {
    for (const method of ['spa', 'tomo', 'screen', UNSURE]) {
      for (const clem of ['yes', 'no', UNSURE]) {
        const r = ids({ sample: 'tissue', temperature: 'rt', method, clem });
        expect(r.slice(0, 2).sort(), `${method}/${clem}`).toEqual(['sections-hole', 'sections-slot']);
      }
    }
    for (const id of ['sections-slot', 'sections-hole']) expect(CANDIDATES.find((c) => c.id === id)!.film.type).toBe('bare');
  });

  it('controlling where cells settle suggests the patterned foils (elongated holes, hole-free window centres)', () => {
    const r = recommend({ sample: 'cells', cellsOnGrid: 'yes', fib: UNSURE, cellControl: 'yes', temperature: 'cryo', method: 'tomo', clem: 'no' }, CANDIDATES);
    expect(r.slice(0, 2).map((x) => x.candidate.id)).toEqual(['cells-elongated-hex', 'cells-elongated-200']);
    const hex = CANDIDATES.find((c) => c.id === 'cells-elongated-hex')!;
    expect(hex.film.type === 'elongated' && hex.film.clearCenter).toBe(35);
  });

  it('suggests the CLEM design when CLEM is needed', () => {
    expect(ids({ sample: 'cells', cellsOnGrid: 'yes', fib: 'no', cellControl: 'no', temperature: 'cryo', method: 'tomo', clem: 'yes' })).toContain('clem-75-r22');
  });
});
