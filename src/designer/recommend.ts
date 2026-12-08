// Rule-based recommendation for "Help me choose" (no AI, no server).
// The questions, candidates and rules are content: src/content/questionnaire.ts
// and src/content/recommendations.ts.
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

/** Score every candidate and return the best 2-3, best first (ties keep the list order). */
export function recommend(answers: Answers, candidates: Candidate[], max = MAX_RECOMMENDATIONS): Recommendation[] {
  const scored = candidates.map((candidate, k) => {
    let score = candidate.base;
    const reasons: string[] = [];
    for (const r of candidate.rules) {
      if (!matches(r.when, answers)) continue;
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

/** A full design spec for a recommended candidate, ready for the Designer. */
export function specFor(c: Candidate): DesignSpec {
  const s = defaultSpec();
  s.name = c.name;
  s.designs[0].name = c.name;
  s.designs[0].grid.mesh = structuredClone(c.mesh);
  s.designs[0].film = structuredClone(c.film);
  return s;
}
