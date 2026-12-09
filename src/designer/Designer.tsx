import { useMemo, useRef, useState } from 'react';
import type { BuildResult, ControlId, DesignSpec, FilmSpec, FilmType, GridDesign, Mesh, MeshType } from '../engine/index.ts';
import {
  MAX_DESIGNS,
  buildDesign,
  defaultFilm,
  defaultMesh,
  filmControls,
  meshControls,
  defaultSpec,
  designLetter,
  filmFieldDiameter,
  bundleFiles,
  describeSpokes,
  radialLayout,
  holeGap,
  holeSize,
  isHoleFilm,
  bundleZip,
  labelTexts,
  loadSpec,
  runChecks,
  summarize,
  validateSpec,
  writeGds,
} from '../engine/index.ts';
import { PROFILE } from '../config/profile.ts';
import { FILM_TYPES, GRID_TYPES } from '../content/catalog.ts';
import { NumberField } from '../components/NumberField.tsx';
import { ProvisionalBadge } from '../components/ProvisionalBadge.tsx';
import { Catalog } from './Catalog.tsx';
import { Preview } from './preview/Preview.tsx';
import { buildScene } from './preview/scene.ts';
import { downloadBytes, fileSlug } from './download.ts';
import { MeshSizeField } from './MeshSizeField.tsx';
import { BarPresetField } from './BarPresetField.tsx';
import { ChecksPanel } from './ChecksPanel.tsx';

/**
 * Per design: the last values of each grid and film type the user had, so
 * switching back restores them. A type never sees another type's values:
 * new types start from defaultMesh() / defaultFilm().
 */
interface TypeMemory {
  mesh: Partial<Record<MeshType, Mesh>>;
  film: Partial<Record<FilmType, FilmSpec>>;
}

function memoryFor(d: GridDesign): TypeMemory {
  return { mesh: { [d.grid.mesh.type]: d.grid.mesh }, film: { [d.film.type]: d.film } };
}

export function Designer({ initial }: { initial?: DesignSpec }) {
  const [spec, setSpec] = useState<DesignSpec>(() => (initial ? structuredClone(initial) : defaultSpec()));
  const [active, setActive] = useState(0);
  // Remember the parameters of each mesh type per design while the user switches types.
  const memory = useRef<TypeMemory[]>(spec.designs.map(memoryFor));

  const issues = useMemo(() => validateSpec(spec, PROFILE), [spec]);
  const lastGood = useRef<{ result: BuildResult; spec: DesignSpec } | null>(null);
  const built = useMemo(() => {
    if (issues.length) return null;
    const result = buildDesign(spec, PROFILE);
    lastGood.current = { result, spec };
    return result;
  }, [spec, issues]);
  const shown = lastGood.current;
  const scene = useMemo(() => (shown ? buildScene(shown.spec, PROFILE, shown.result) : null), [shown]);

  const n = spec.designs.length;
  const a = Math.min(active, n - 1);
  const design = spec.designs[a];
  const g = design.grid;
  const f = design.film;
  const at = (p: string) => `designs.${a}.${p}`;
  const issueAt = (path: string) => issues.find((i) => i.path === path)?.message;
  const L = PROFILE.limits;

  const update = (fn: (s: DesignSpec) => void) =>
    setSpec((prev) => {
      const next: DesignSpec = structuredClone(prev);
      fn(next);
      next.designs.forEach((d, k) => {
        const mem = (memory.current[k] ??= memoryFor(d));
        mem.mesh[d.grid.mesh.type] = d.grid.mesh;
        mem.film[d.film.type] = d.film;
      });
      return next;
    });
  /** Edit the active design. */
  const updateDesign = (fn: (d: GridDesign) => void) => update((s) => fn(s.designs[a]));

  const setDesignCount = (count: number) => {
    update((s) => {
      while (s.designs.length < count) {
        const copy = structuredClone(s.designs[s.designs.length - 1]);
        copy.name = `Design ${designLetter(s.designs.length)}`;
        s.designs.push(copy);
      }
      s.designs.length = count;
    });
    memory.current.length = Math.min(memory.current.length, count);
    setActive((x) => Math.min(x, count - 1));
  };

  /** One Designer control; which ones appear is decided by meshControls() / filmControls(). */
  const control = (id: ControlId) => {
    const m = g.mesh;
    switch (id) {
      case 'mesh-size':
      case 'equivalent-mesh':
        if (m.type !== 'square' && m.type !== 'hex') return null;
        return (
          <MeshSizeField
            key={`${a}-${m.type}`}
            mesh={m}
            pitchRange={m.type === 'square' ? L.squarePitch : L.hexPitch}
            pitchError={issueAt(at('grid.mesh.pitch'))}
            onChange={(mm) => updateDesign((d) => (d.grid.mesh = mm))}
          />
        );
      case 'bar-preset':
        if (m.type !== 'bars') return null;
        return <BarPresetField key={id} mesh={m} onChange={(mm) => updateDesign((d) => (d.grid.mesh = mm))} />;
      case 'slot':
        if (m.type !== 'bars') return null;
        return (
          <NumberField
            key={id}
            label="Slot width"
            value={m.slot}
            range={L.slotWidth}
            onChange={(v) => updateDesign((d) => d.grid.mesh.type === 'bars' && (d.grid.mesh.slot = v))}
            hint={`Bar pitch ${+(m.bar + m.slot).toFixed(2)} µm · open area ${Math.round((100 * m.slot) / (m.bar + m.slot))}%`}
            error={issueAt(at('grid.mesh.slot'))}
          />
        );
      case 'ring-spacing': {
        if (m.type !== 'radial') return null;
        const lay = radialLayout(m, g.diameter / 2 - g.rimWidth);
        return (
          <NumberField
            key={id}
            label="Ring spacing (centre to centre)"
            value={m.ringSpacing}
            range={L.ringSpacing}
            onChange={(v) => updateDesign((d) => d.grid.mesh.type === 'radial' && (d.grid.mesh.ringSpacing = v))}
            hint={`${lay.rings.length} rings · ${describeSpokes(lay)}`}
            error={issueAt(at('grid.mesh.ringSpacing'))}
          />
        );
      }
      case 'hub-radius':
        if (m.type !== 'radial') return null;
        return (
          <NumberField
            key={id}
            label="Hub radius"
            value={m.hubRadius}
            range={L.hubRadius}
            onChange={(v) => updateDesign((d) => d.grid.mesh.type === 'radial' && (d.grid.mesh.hubRadius = v))}
            error={issueAt(at('grid.mesh.hubRadius'))}
          />
        );
      case 'bar':
        return (
          <NumberField
            key={id}
            label={m.type === 'radial' ? 'Ring and spoke width' : 'Bar width'}
            value={m.bar}
            range={L.meshBar}
            onChange={(v) => updateDesign((d) => (d.grid.mesh.bar = v))}
            error={issueAt(at('grid.mesh.bar'))}
          />
        );
      case 'hole-diameter':
        if (f.type !== 'round') return null;
        return (
          <NumberField
            key={id}
            label="Hole diameter"
            value={f.diameter}
            range={L.holeDiameter}
            step={0.1}
            onChange={(v) => updateDesign((d) => d.film.type === 'round' && (d.film.diameter = v))}
            error={issueAt(at('film.diameter'))}
          />
        );
      case 'hole-side':
        if (f.type !== 'square') return null;
        return (
          <NumberField
            key={id}
            label="Hole side"
            value={f.side}
            range={L.holeSide}
            step={0.1}
            onChange={(v) => updateDesign((d) => d.film.type === 'square' && (d.film.side = v))}
            error={issueAt(at('film.side'))}
          />
        );
      case 'hole-spacing': {
        if (f.type !== 'round' && f.type !== 'square') return null;
        const gap = holeGap(f);
        return (
          <NumberField
            key={id}
            label="Spacing (edge to edge)"
            value={f.spacing}
            range={L.holeSpacing}
            step={0.1}
            onChange={(v) => updateDesign((d) => (d.film.type === 'round' || d.film.type === 'square') && (d.film.spacing = v))}
            hint={
              `Pitch ${+(holeSize(f) + f.spacing).toFixed(3)} µm` +
              (gap < f.spacing ? ` · neighbouring rows ${+gap.toFixed(3)} µm apart` : '')
            }
            error={issueAt(at('film.spacing'))}
          />
        );
      }
      case 'lattice':
        if (f.type !== 'round' && f.type !== 'square') return null;
        return (
          <div className="field" key={id}>
            <label htmlFor="lattice">Lattice</label>
            <select
              id="lattice"
              value={f.lattice}
              onChange={(e) =>
                updateDesign((d) => (d.film.type === 'round' || d.film.type === 'square') && (d.film.lattice = e.target.value as 'triangular' | 'square'))
              }
            >
              <option value="triangular">{f.type === 'round' ? 'Triangular (as reference masks)' : 'Triangular (rows offset by half a pitch)'}</option>
              <option value="square">Square</option>
            </select>
          </div>
        );
      case 'opening-offset':
        if (f.type !== 'bare') return null;
        return (
          <NumberField
            key={id}
            label="Window opening offset"
            value={f.openingOffset}
            range={L.openingOffset}
            step={0.5}
            onChange={(v) => updateDesign((d) => d.film.type === 'bare' && (d.film.openingOffset = v))}
            hint="Positive grows the openings, negative shrinks them"
            error={issueAt(at('film.openingOffset'))}
          />
        );
      default:
        return null;
    }
  };

  const download = (which: 'gds' | 'csv' | 'json' | 'txt' | 'zip') => {
    if (!built) return;
    const base = fileSlug(spec.name);
    if (which === 'gds') {
      downloadBytes(writeGds(built.library), `${base}.gds`, 'application/octet-stream');
      return;
    }
    const files = bundleFiles(spec, PROFILE, built, base);
    if (which === 'zip') {
      downloadBytes(bundleZip(files), `${base}.zip`, 'application/zip');
      return;
    }
    const f = files.find((x) => x.name.endsWith(`.${which}`))!;
    downloadBytes(f.data, f.name, f.type);
  };

  const [loadError, setLoadError] = useState<string | null>(null);
  const loadFile = async (file: File) => {
    try {
      const next = loadSpec(JSON.parse(await file.text()));
      memory.current = next.designs.map(memoryFor);
      setActive(0);
      setSpec(next);
      setLoadError(null);
    } catch (e) {
      setLoadError(`Could not load ${file.name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const shownFilm = shown?.spec.designs[Math.min(a, shown.spec.designs.length - 1)].film;
  const holePitch = shownFilm && isHoleFilm(shownFilm) ? holeSize(shownFilm) + shownFilm.spacing : 0;
  const stats = built?.stats;
  const checks = useMemo(() => (built ? runChecks(spec, PROFILE, built) : null), [built, spec]);

  return (
    <div className="designer">
      <section className="designer-controls" aria-label="Design parameters">
        <div className="panel">
          <div className="field">
            <label htmlFor="design-name">Wafer design name</label>
            <input id="design-name" type="text" value={spec.name} onChange={(e) => update((s) => (s.name = e.target.value))} />
          </div>
          <div className="load-row">
            <label className="secondary file-button">
              Load design (.json)
              <input
                type="file"
                accept=".json,application/json"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) void loadFile(file);
                  e.target.value = '';
                }}
              />
            </label>
            {loadError && <span className="issues">{loadError}</span>}
          </div>
          <div className="field sector-field">
            <span className="field-label" id="sectors-label">
              Designs on this wafer
            </span>
            <div className="segmented" role="radiogroup" aria-labelledby="sectors-label">
              {Array.from({ length: MAX_DESIGNS }, (_, k) => k + 1).map((c) => (
                <button key={c} type="button" role="radio" aria-checked={n === c} className={n === c ? 'on' : ''} onClick={() => setDesignCount(c)}>
                  {c}
                </button>
              ))}
            </div>
            <span className="field-help">
              {n === 1
                ? 'One design on every grid position.'
                : `The wafer is split into ${n} sectors. Each grid gets ${n > 1 ? 'design ID dots in its rim (A = 1, B = 2, C = 3 dots)' : ''}.`}
            </span>
          </div>
          {n > 1 && (
            <div className="design-tabs" role="tablist" aria-label="Design to edit">
              {spec.designs.map((d, k) => (
                <button key={k} type="button" role="tab" aria-selected={k === a} className={k === a ? 'on' : ''} onClick={() => setActive(k)}>
                  <span className={`swatch swatch-design-${designLetter(k).toLowerCase()}`} /> {designLetter(k)}: {d.name}
                  {built ? ` (${built.designs[k].stats.gridCount})` : ''}
                </button>
              ))}
            </div>
          )}
          {n > 1 && (
            <div className="field">
              <label htmlFor="design-label">Name of design {designLetter(a)}</label>
              <input id="design-label" type="text" value={design.name} onChange={(e) => updateDesign((d) => (d.name = e.target.value))} />
            </div>
          )}
        </div>

        <div className="panel">
          <h2>
            Grid{n > 1 ? ` (design ${designLetter(a)})` : ''} <ProvisionalBadge />
          </h2>
          <Catalog
            label="Grid type"
            entries={GRID_TYPES}
            selected={g.mesh.type}
            onSelect={(id) =>
              updateDesign((d) => {
                const type = id as MeshType;
                d.grid.mesh = structuredClone(memory.current[a]?.mesh[type] ?? defaultMesh(type));
              })
            }
          />
          <div className="fields">
            <NumberField
              label="Grid diameter"
              value={g.diameter}
              range={L.gridDiameter}
              onChange={(v) => update((s) => s.designs.forEach((d) => (d.grid.diameter = v)))}
              hint={n > 1 ? 'Shared by all designs' : undefined}
              error={issueAt(at('grid.diameter'))}
            />
            <NumberField
              label="Rim width"
              value={g.rimWidth}
              range={L.rimWidth}
              onChange={(v) => updateDesign((d) => (d.grid.rimWidth = v))}
              error={issueAt(at('grid.rimWidth'))}
            />
          </div>
          <div className="fields fields-mesh">{meshControls(g.mesh).map((c) => control(c))}</div>
          <div className={`field institution-field${issueAt('institution') ? ' field-invalid' : ''}`}>
            <label htmlFor="institution">Institution name{n > 1 ? ' (all designs)' : ''}</label>
            <input
              id="institution"
              type="text"
              value={spec.institution}
              maxLength={40}
              onChange={(e) => update((s) => (s.institution = e.target.value))}
            />
            <span className="field-help">
              {issueAt('institution') ??
                (spec.institution
                  ? 'Written in the top of the rim (layer 1, cut out of layer 2). It reads mirrored from the back, so it shows which side is up.'
                  : 'Empty: the grid then has no side indicator, so front and back cannot be told apart.')}
            </span>
          </div>
        </div>

        <div className="panel">
          <h2>
            Film{n > 1 ? ` (design ${designLetter(a)})` : ''} <ProvisionalBadge />
          </h2>
          <Catalog
            label="Film type"
            entries={FILM_TYPES}
            selected={f.type}
            onSelect={(id) =>
              updateDesign((d) => {
                const type = id as FilmType;
                d.film = structuredClone(memory.current[a]?.film[type] ?? defaultFilm(type));
              })
            }
          />
          {filmControls(f).length > 0 && <div className="fields">{filmControls(f).map((c) => control(c))}</div>}
          {f.type === 'continuous' && <p className="note">Layer 1 stays empty inside the grid: one closed foil.</p>}
          {isHoleFilm(f) && (
            <p className="note">
              {f.type === 'round' ? `R${+f.diameter.toFixed(2)}/${+f.spacing.toFixed(2)}. ` : ''}Holes extend {PROFILE.holeFieldMargin} µm beyond the grid
              edge ({+filmFieldDiameter(g.diameter, PROFILE).toFixed(1)} µm field), so they still reach the rim if the layers
              are slightly misaligned. This margin is a process setting.
            </p>
          )}
        </div>

        <div className="panel">
          <h2>Wafer <ProvisionalBadge /></h2>
          <div className="fields">
            <div className="field">
              <label htmlFor="wafer-size">Wafer size</label>
              <select id="wafer-size" value={spec.wafer.size} onChange={(e) => update((s) => (s.wafer.size = e.target.value))}>
                {PROFILE.waferSizes.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.label}
                  </option>
                ))}
              </select>
              <span className="field-help">
                {built?.wafer.placementRule === 'centre-in-outline'
                  ? 'Usable area from the reference masks'
                  : `${PROFILE.edgeExclusion / 1000} mm edge exclusion`}
              </span>
            </div>
            <NumberField
              label="Grid spacing on wafer"
              value={spec.wafer.pitch}
              range={L.waferPitch}
              onChange={(v) => update((s) => (s.wafer.pitch = v))}
              hint="Centre to centre, hexagonal layout"
              error={issueAt('wafer.pitch')}
            />
          </div>
          <div className="checks-row">
            <label className="toggle">
              <input type="checkbox" checked={spec.wafer.frame.ring} onChange={(e) => update((s) => (s.wafer.frame.ring = e.target.checked))} />
              Frame ring (layer 1, {PROFILE.waferField.ring / 1000} mm)
            </label>
            <label className="toggle">
              <input type="checkbox" checked={spec.wafer.frame.labels} onChange={(e) => update((s) => (s.wafer.frame.labels = e.target.checked))} />
              Layer labels
            </label>
          </div>
          {spec.wafer.frame.labels && (
            <div className="fields fields-labels">
              <div className={`field${issueAt('wafer.frame.layer1Label') ? ' field-invalid' : ''}`}>
                <label htmlFor="label-1">Layer 1 label (drawn on layer 1)</label>
                <input
                  id="label-1"
                  type="text"
                  value={spec.wafer.frame.layer1Label}
                  placeholder={labelTexts(spec)[0]}
                  onChange={(e) => update((s) => (s.wafer.frame.layer1Label = e.target.value))}
                />
                <span className="field-help">{issueAt('wafer.frame.layer1Label') ?? 'Empty = automatic from the wafer design name'}</span>
              </div>
              <div className={`field${issueAt('wafer.frame.layer2Label') ? ' field-invalid' : ''}`}>
                <label htmlFor="label-2">Layer 2 label (cut out of layer 2)</label>
                <input
                  id="label-2"
                  type="text"
                  value={spec.wafer.frame.layer2Label}
                  placeholder={labelTexts(spec)[1]}
                  onChange={(e) => update((s) => (s.wafer.frame.layer2Label = e.target.value))}
                />
                <span className="field-help">{issueAt('wafer.frame.layer2Label') ?? 'Each plate shows only its own line'}</span>
              </div>
            </div>
          )}
          {built?.frame?.labelIssue && <p className="issues">Labels: {built.frame.labelIssue}.</p>}
        </div>
      </section>

      <section className="designer-output" aria-label="Preview and download">
        {scene ? <Preview scene={scene} holePitch={holePitch} /> : <div className="preview preview-empty">No valid design yet.</div>}

        <div className="panel">
          <h2>Summary</h2>
          {stats && built ? (
            <>
              <dl className="stats">
                <dt>Grids on wafer</dt>
                <dd>
                  {stats.gridCount}
                  {n > 1 ? ` (${built.designs.map((d, k) => `${designLetter(k)} ${d.stats.gridCount}`).join(', ')})` : ''}
                </dd>
                <dt>Alignment marks</dt>
                <dd>
                  {built.wafer.marks.length} windows
                  {built.wafer.removedForMarks > 0
                    ? ` · ${built.wafer.removedForMarks} grids removed to make room`
                    : ' · no grids removed'}
                </dd>
                {built.struts && (
                  <>
                    <dt>Release struts</dt>
                    <dd>
                      {built.struts.bridges} bridges · {built.struts.spokes} spokes
                      {built.struts.skipped > 0 ? ` · ${built.struts.skipped} spokes skipped` : ''}
                    </dd>
                  </>
                )}
                <dt>Holes on wafer</dt>
                <dd>{stats.holesOnWafer.toLocaleString()}</dd>
              </dl>
              <table className="design-table">
                <thead>
                  <tr>
                    {n > 1 && <th scope="col">Design</th>}
                    <th scope="col">Windows / slots per grid</th>
                    <th scope="col">Open area inside rim</th>
                    <th scope="col">Holes per grid</th>
                    {n > 1 && <th scope="col">ID dots</th>}
                  </tr>
                </thead>
                <tbody>
                  {built.designs.map((d, k) => (
                    <tr key={k}>
                      {n > 1 && (
                        <th scope="row">
                          {designLetter(k)}: {spec.designs[k]?.name}
                        </th>
                      )}
                      <td>{d.stats.windowsPerGrid.toLocaleString()}</td>
                      <td>{(100 * d.stats.openAreaFractionInsideRim).toFixed(1)} %</td>
                      <td>{d.stats.holesPerGrid.toLocaleString()}</td>
                      {n > 1 && <td>{d.grid.idDots.length / PROFILE.designId.anglesDeg.length} per group</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              {n > 1 && built.wafer.sectors.lineGap < 50 && (
                <p className="issues">A grid sits on a sector line ({built.wafer.sectors.lineGap.toFixed(0)} µm away); its design is ambiguous.</p>
              )}
            </>
          ) : (
            <ul className="issues" role="alert">
              {issues.map((i) => (
                <li key={i.path + i.message}>
                  <code>{i.path}</code> {i.message}
                </li>
              ))}
            </ul>
          )}
          <div className="actions">
            <button type="button" className="primary" disabled={!built} onClick={() => download('gds')}>
              Download GDS
            </button>
            <button type="button" className="secondary" disabled={!built} onClick={() => download('zip')}>
              Download all (.zip)
            </button>
            <ProvisionalBadge />
            {checks && summarize(checks).fail > 0 && <span className="issues">The design has failed checks (see below).</span>}
          </div>
        </div>
        <div className="panel downloads">
          <h2>Other files</h2>
          <ul className="download-list">
            <li>
              <button type="button" className="link-button" disabled={!built} onClick={() => download('csv')}>
                Grid manifest (.csv)
              </button>{' '}
              one row per grid: position, sector, design, mesh and film parameters
            </li>
            <li>
              <button type="button" className="link-button" disabled={!built} onClick={() => download('json')}>
                Design spec (.json)
              </button>{' '}
              load it back here with "Load design"
            </li>
            <li>
              <button type="button" className="link-button" disabled={!built} onClick={() => download('txt')}>
                Methods paragraph (.txt)
              </button>{' '}
              every dimension, ready to adapt for a paper
            </li>
          </ul>
        </div>
        {checks && <ChecksPanel checks={checks} />}
      </section>
    </div>
  );
}
