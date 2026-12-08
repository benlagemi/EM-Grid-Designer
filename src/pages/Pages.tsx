import { ABOUT, HOME, PROTOCOL } from '../content/pages.ts';
import { href } from './routes.ts';

export function HomePage() {
  return (
    <div className="page-narrow">
      <h1>{HOME.title}</h1>
      <p className="lead">{HOME.intro}</p>
      <div className="entry-cards">
        <a className="entry-card" href={href('/designer')}>
          <span className="entry-title">{HOME.designer.title}</span>
          <span>{HOME.designer.text}</span>
          <span className="entry-button">{HOME.designer.button} →</span>
        </a>
        <a className="entry-card" href={href('/help')}>
          <span className="entry-title">{HOME.help.title}</span>
          <span>{HOME.help.text}</span>
          <span className="entry-button">{HOME.help.button} →</span>
        </a>
      </div>
    </div>
  );
}

export function ProtocolPage() {
  return (
    <div className="page-narrow">
      <h1>{PROTOCOL.title}</h1>
      <p className="placeholder-note">{PROTOCOL.status}</p>
      <ol className="steps">
        {PROTOCOL.steps.map((s) => (
          <li key={s.title}>
            <strong>{s.title}.</strong> {s.text}
          </li>
        ))}
      </ol>
    </div>
  );
}

export function AboutPage() {
  return (
    <div className="page-narrow">
      <h1>{ABOUT.title}</h1>
      <p>{ABOUT.text}</p>
      <dl className="stats">
        <dt>Paper</dt>
        <dd>{ABOUT.paper}</dd>
        <dt>DOI</dt>
        <dd>{ABOUT.doi}</dd>
        <dt>Source code</dt>
        <dd>
          <a href={ABOUT.github}>{ABOUT.github.replace('https://', '')}</a>
        </dd>
        <dt>How to cite</dt>
        <dd>{ABOUT.citeAs}</dd>
      </dl>
    </div>
  );
}
