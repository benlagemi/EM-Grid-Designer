import { useMemo, useState } from 'react';
import type { DesignSpec } from '../engine/index.ts';
import { EXPERIENCES, type Experience, type FabricationRoute } from '../content/experiences.ts';
import { FORM_URL, formReady } from '../content/experiences-config.ts';
import { EXPERIENCES_PAGE as T } from '../content/pages.ts';
import { InfoPopover } from '../components/InfoPopover.tsx';
import { experienceSpec, filmTypeName, gridTypeName, imageUrl } from '../designer/experiences.ts';
import { downloadBytes } from '../designer/download.ts';

function ShareButton() {
  if (!formReady()) {
    return (
      <button type="button" className="primary" disabled>
        {T.shareSoon}
      </button>
    );
  }
  return (
    <a className="primary button-link" href={FORM_URL} target="_blank" rel="noopener noreferrer">
      {T.share} <span className="visually-hidden">(opens a form in a new tab)</span>
    </a>
  );
}

function formatDate(iso: string) {
  return new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { year: 'numeric', month: 'long', day: 'numeric' });
}

function ExperienceCard({ e, onOpen }: { e: Experience; onOpen: (spec: DesignSpec) => void }) {
  const loaded = useMemo(() => experienceSpec(e), [e]);
  const who = [e.name, e.institution].filter(Boolean).join(', ');
  return (
    <article className="panel experience" aria-labelledby={`exp-${e.id}`}>
      <h2 id={`exp-${e.id}`}>{e.title}</h2>
      <p className="experience-meta">
        <time dateTime={e.date}>{formatDate(e.date)}</time>
        {who && <> · {who}</>}
      </p>
      <ul className="experience-tags" aria-label="Design">
        <li>{gridTypeName(e.gridType)}</li>
        <li>{filmTypeName(e.filmType)}</li>
        <li>{T.routes[e.route]}</li>
      </ul>
      <dl className="experience-text">
        <dt>{T.sections.worked}</dt>
        <dd>{e.worked}</dd>
        <dt>{T.sections.didNotWork}</dt>
        <dd>{e.didNotWork}</dd>
        <dt>{T.sections.imaging}</dt>
        <dd>{e.imaging}</dd>
      </dl>
      {e.images.length > 0 && (
        <div className="experience-images">
          {e.images.map((im, k) => (
            <figure key={k}>
              <a href={imageUrl(im.src)} target="_blank" rel="noopener noreferrer">
                <img src={imageUrl(im.src)} alt={im.alt} loading="lazy" />
              </a>
              <figcaption>
                {im.credit} · {im.licence}
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      {loaded && (
        <div className="actions">
          {'spec' in loaded ? (
            <>
              <button type="button" className="primary" onClick={() => onOpen(loaded.spec)}>
                {T.open}
              </button>
              <button
                type="button"
                className="link-button"
                onClick={() => downloadBytes(new TextEncoder().encode(JSON.stringify(e.spec, null, 2)), `${e.id}.json`, 'application/json')}
              >
                {T.downloadSpec}
              </button>
            </>
          ) : (
            <span className="issues">{T.specError}</span>
          )}
        </div>
      )}
    </article>
  );
}

export function ExperiencesPage({ onOpen, entries = EXPERIENCES }: { onOpen: (spec: DesignSpec) => void; entries?: Experience[] }) {
  const [grid, setGrid] = useState('');
  const [route, setRoute] = useState<'' | FabricationRoute>('');
  const gridTypes = [...new Set(entries.map((e) => e.gridType))];
  const routes = [...new Set(entries.map((e) => e.route))];
  const shown = entries.filter((e) => (!grid || e.gridType === grid) && (!route || e.route === route));

  return (
    <div className="page-narrow page-experiences">
      <h1>
        {T.title} <InfoPopover title={T.title} paragraphs={T.info} />
      </h1>
      <p className="lead">{T.intro}</p>
      <div className="experience-share">
        <ShareButton />
        <span className="muted">{T.moderation}</span>
      </div>

      {entries.length === 0 ? (
        <section className="panel experience-empty">
          <h2>{T.emptyTitle}</h2>
          <p>{T.emptyText}</p>
          <ShareButton />
        </section>
      ) : (
        <>
          <div className="experience-filters fields">
            <div className="field">
              <label htmlFor="exp-grid">{T.filters.grid}</label>
              <select id="exp-grid" value={grid} onChange={(ev) => setGrid(ev.target.value)}>
                <option value="">{T.filters.all}</option>
                {gridTypes.map((g) => (
                  <option key={g} value={g}>
                    {gridTypeName(g)}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="exp-route">{T.filters.route}</label>
              <select id="exp-route" value={route} onChange={(ev) => setRoute(ev.target.value as '' | FabricationRoute)}>
                <option value="">{T.filters.all}</option>
                {routes.map((r) => (
                  <option key={r} value={r}>
                    {T.routes[r]}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <p className="results-count" role="status">
            {shown.length} of {entries.length}
          </p>
          {shown.length ? (
            <div className="experience-list">
              {shown.map((e) => (
                <ExperienceCard key={e.id} e={e} onOpen={onOpen} />
              ))}
            </div>
          ) : (
            <p className="note">{T.noMatch}</p>
          )}
        </>
      )}
    </div>
  );
}
