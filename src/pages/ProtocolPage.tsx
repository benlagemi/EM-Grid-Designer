import { useRef, useState, type KeyboardEvent } from 'react';
import { InfoPopover } from '../components/InfoPopover.tsx';
import { initialRoute } from '../designer/fabrication.ts';
import { PROTOCOL as T, STEPS, isExposure, isTbc, type Exposure, type ProtocolStep, type RecipeItem, type RecipeRow, type Route } from '../content/protocol.ts';

const ROUTE_ORDER: Route[] = ['photomask', 'maskless'];

function Rows({ rows }: { rows: RecipeRow[] }) {
  if (!rows.length) return null;
  return (
    <dl className="recipe-rows">
      {rows.map((r) => (
        <div key={r.label}>
          <dt>{r.label}</dt>
          <dd>{isTbc(r) ? <span className="tbc">{T.tbc}</span> : r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function ExposureTabs({ stepId, exposure, route, setRoute }: { stepId: string; exposure: Exposure; route: Route; setRoute: (r: Route) => void }) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent) => {
    const i = ROUTE_ORDER.indexOf(route);
    let next = -1;
    if (e.key === 'ArrowRight') next = (i + 1) % ROUTE_ORDER.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + ROUTE_ORDER.length) % ROUTE_ORDER.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = ROUTE_ORDER.length - 1;
    if (next < 0) return;
    e.preventDefault();
    setRoute(ROUTE_ORDER[next]);
    refs.current[next]?.focus();
  };
  const panel = exposure[route];
  return (
    <div className="exposure">
      <div className="exposure-tabs" role="tablist" aria-label="Exposure route" onKeyDown={onKey}>
        {ROUTE_ORDER.map((r, k) => (
          <button
            key={r}
            ref={(el) => {
              refs.current[k] = el;
            }}
            type="button"
            role="tab"
            id={`${stepId}-tab-${r}`}
            aria-selected={route === r}
            aria-controls={`${stepId}-panel`}
            tabIndex={route === r ? 0 : -1}
            onClick={() => setRoute(r)}
          >
            {T.routes[r]}
            {r === 'photomask' && <span className="badge-validated">{T.validated}</span>}
          </button>
        ))}
      </div>
      <div className="exposure-panel" role="tabpanel" id={`${stepId}-panel`} aria-labelledby={`${stepId}-tab-${route}`}>
        <Rows rows={panel.rows} />
        {panel.notes.map((n) => (
          <p key={n} className="exposure-note">
            {n}
          </p>
        ))}
      </div>
    </div>
  );
}

/** Groups consecutive rows; an exposure block breaks the group. */
function groups(items: RecipeItem[]): (RecipeRow[] | Exposure)[] {
  const out: (RecipeRow[] | Exposure)[] = [];
  for (const i of items) {
    if (isExposure(i)) out.push(i.exposure);
    else if (Array.isArray(out[out.length - 1])) (out[out.length - 1] as RecipeRow[]).push(i);
    else out.push([i]);
  }
  return out;
}

function Step({ step, n, route, setRoute }: { step: ProtocolStep; n: number; route: Route; setRoute: (r: Route) => void }) {
  return (
    <li className="protocol-step" id={`step-${step.id}`}>
      <h2>
        <span className="step-number">{n}</span>
        <span className="step-title">{step.title}</span>
        {step.layer && <span className={`layer-tag layer-tag-${step.layer}`}>{T.layerTag(step.layer)}</span>}
        {step.info && <InfoPopover title={step.title} paragraphs={step.info} />}
      </h2>
      <p>{step.text}</p>
      <div className="recipe">
        <h3>{T.recipeTitle}</h3>
        {step.recipeNote && <p className="recipe-note">{step.recipeNote}</p>}
        {groups(step.recipe).map((g, k) =>
          Array.isArray(g) ? <Rows key={k} rows={g} /> : <ExposureTabs key={k} stepId={step.id} exposure={g} route={route} setRoute={setRoute} />,
        )}
      </div>
      {step.safety && (
        <div className="safety-box" role="note">
          <strong>{T.safetyTitle}:</strong> {step.safety}
        </div>
      )}
    </li>
  );
}

export function ProtocolPage() {
  // One route choice for the whole page: a user follows one route.
  // Opens on the tab of the route chosen in the Designer (or ?route=), else photomask.
  const [route, setRoute] = useState<Route>(() => initialRoute(window.location.hash));
  return (
    <div className="page-narrow page-protocol">
      <h1>
        {T.title} <InfoPopover title={T.layersTitle} paragraphs={T.layersInfo} />
      </h1>
      <p className="lead">{T.intro}</p>
      <p className="placeholder-note">{T.noteShort}</p>
      <ol className="protocol-steps">
        {STEPS.map((s, k) => (
          <Step key={s.id} step={s} n={k} route={route} setRoute={setRoute} />
        ))}
      </ol>
      <div className="closing-note" role="note">
        {T.noteFull}
      </div>
    </div>
  );
}
