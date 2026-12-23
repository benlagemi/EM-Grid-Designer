import { useMemo, useState } from 'react';
import { HELP } from '../content/pages.ts';
import { CANDIDATES } from '../content/recommendations.ts';
import { pruneAnswers, recommend, specFor, visibleQuestions, type Answers } from '../designer/recommend.ts';
import type { DesignSpec } from '../engine/index.ts';
import { MESH_CONVENTION_UM } from '../engine/index.ts';
import type { Candidate } from '../content/recommendations.ts';

function describe(c: Candidate): string {
  const m = c.mesh;
  const mesh =
    m.type === 'bars'
      ? `parallel bars: ${m.bar} µm bars, ${m.slot} µm slots`
      : m.type === 'radial'
        ? `radial: ${m.bar} µm rings and spokes, rings ${m.ringSpacing} µm apart, ${m.hubRadius} µm hub`
      : m.type === 'slot'
        ? `slot grid: one ${m.length} × ${m.width} µm opening`
      : m.type === 'hole'
        ? `hole grid: one ${m.diameter} µm opening`
      : `${m.type === 'hex' ? 'hexagonal' : 'square'} mesh: ${m.pitch} µm pitch (≈ ${Math.round(MESH_CONVENTION_UM / m.pitch)} mesh), ${m.bar} µm bars`;
  const f = c.film;
  const film =
    f.type === 'round'
      ? `R${f.diameter}/${f.spacing} holes, ${f.lattice} lattice`
      : f.type === 'square'
        ? `${f.side} µm square holes, ${f.spacing} µm apart, ${f.lattice} lattice`
      : f.type === 'elongated'
        ? `${f.width} × ${f.length} µm elongated holes at ${f.pitchX} × ${f.pitchY} µm${f.lattice === 'offset' ? ', offset columns' : ''}${f.clearCenter > 0 ? `, ${f.clearCenter} µm hole-free window centres` : ''}`
        : f.type === 'bare'
        ? m.type === 'slot' || m.type === 'hole'
          ? 'no foil (bare): add your own film'
          : 'bare mesh, foil removed in the windows'
        : 'continuous foil';
  return `${mesh} · ${film}`;
}

export function HelpPage({ onOpen }: { onOpen: (spec: DesignSpec) => void }) {
  const [answers, setAnswers] = useState<Answers>({});
  const results = useMemo(() => recommend(answers, CANDIDATES), [answers]);
  const shown = visibleQuestions(answers);
  const answered = shown.filter((q) => answers[q.id]).length;

  return (
    <div className="page-narrow">
      <h1>{HELP.title}</h1>
      <p className="lead">{HELP.intro}</p>
      <p className="placeholder-note">{HELP.status}</p>
      <form className="questionnaire" onSubmit={(e) => e.preventDefault()}>
        {shown.map((q) => (
          <fieldset key={q.id} className="question">
            <legend>{q.text}</legend>
            {q.help && <p className="field-help">{q.help}</p>}
            <div className="options">
              {q.options.map((o) => (
                <label key={o.id} className={`option${answers[q.id] === o.id ? ' option-on' : ''}`}>
                  <input
                    type="radio"
                    name={q.id}
                    value={o.id}
                    checked={answers[q.id] === o.id}
                    onChange={() => setAnswers(pruneAnswers({ ...answers, [q.id]: o.id }))}
                  />
                  {o.label}
                </label>
              ))}
            </div>
          </fieldset>
        ))}
      </form>

      <section className="results" aria-live="polite">
        <h2>
          {HELP.resultsTitle}
          <span className="results-count">
            {answered} of {shown.length} questions answered
          </span>
        </h2>
        <ol className="result-list">
          {results.map((r) => (
            <li key={r.candidate.id} className="result panel">
              <div className="result-head">
                <strong>{r.candidate.name}</strong>
                <button type="button" className="primary" onClick={() => onOpen(specFor(r.candidate))}>
                  {HELP.openButton}
                </button>
              </div>
              <p className="note">{describe(r.candidate)}</p>
              {r.reasons.length > 0 ? (
                <ul className="reasons">
                  {r.reasons.map((t) => (
                    <li key={t}>{t}</li>
                  ))}
                </ul>
              ) : (
                <p className="note">A general-purpose design; answer more questions for a better match.</p>
              )}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
