// Rule-based recommendation for "Help me choose" (no AI, no server).
// The questions, candidates and rules are content: src/content/questionnaire.ts
// and src/content/recommendations.ts.
import type { Question } from '../content/questionnaire.ts';
import { QUESTIONS } from '../content/questionnaire.ts';
import type { Candidate } from '../content/recommendations.ts';
import { MAX_RECOMMENDATIONS } from '../content/recommendations.ts';
import type { DesignSpec } from '../engine/spec.ts';
import { defaultSpec } from '../engine/spec.ts';

/** question id -> chosen option id */
export type Answers = Record<string, string | undefined>;

export interface Recommendation {
  candidate: Candidate;
  score: number;
  reasons: string[];
}

function matches(when: Record<string, string[]>, answers: Answers): boolean {
  return Object.entries(when).every(([q, opts]) => {
    const a = answers[q];
    return a !== undefined && opts.includes(a);
  });
}

/**
 * The answers without those to hidden questions (a question is hidden when
 * its showIf does not match; questions are taken in order, so a follow-up of
 * a follow-up disappears with it).
 */
export function pruneAnswers(answers: Answers, questions: Question[] = QUESTIONS): Answers {
  const kept: Answers = {};
  for (const q of questions) {
    if (q.showIf && !matches(q.showIf, kept)) continue;
    if (answers[q.id] !== undefined) kept[q.id] = answers[q.id];
  }
  return kept;
}

/** The questions to show for these answers, in order. */
export function visibleQuestions(answers: Answers, questions: Question[] = QUESTIONS): Question[] {
  const kept = pruneAnswers(answers, questions);
  return questions.filter((q) => !q.showIf || matches(q.showIf, kept));
}

/** Score every candidate and return the best 2-3, best first (ties keep the list order). */
export function recommend(answers: Answers, candidates: Candidate[], max = MAX_RECOMMENDATIONS): Recommendation[] {
  const given = pruneAnswers(answers);
  const scored = candidates.map((candidate, k) => {
    let score = candidate.base;
    const reasons: string[] = [];
    for (const r of candidate.rules) {
      if (!matches(r.when, given)) continue;
      score += r.points;
      if (r.reason && r.points > 0) reasons.push(r.reason);
    }
    return { candidate, score, reasons, k };
  });
  scored.sort((a, b) => b.score - a.score || a.k - b.k);
  // Show at least two; a third only if it has something positive to say.
  const top = scored.slice(0, max).filter((s, i) => i < 2 || s.reasons.length > 0);
  return top.map(({ candidate, score, reasons }) => ({ candidate, score, reasons }));
}

/** The candidate name in printable ASCII: it becomes the plate label text (× -> x, µm -> um). */
export function asciiName(name: string): string {
  return name.replace(/×/g, 'x').replace(/µ/g, 'u').replace(/[^\x20-\x7e]/g, '');
}

/** A full design spec for a recommended candidate, ready for the Designer. */
export function specFor(c: Candidate): DesignSpec {
  const s = defaultSpec();
  s.name = asciiName(c.name);
  s.designs[0].name = c.name;
  s.designs[0].grid.mesh = structuredClone(c.mesh);
  s.designs[0].film = structuredClone(c.film);
  return s;
}
