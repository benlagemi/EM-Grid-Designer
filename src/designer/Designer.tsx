import { useMemo, useRef, useState } from 'react';
import type { BarsMesh, BuildResult, DesignSpec, HexMesh, SquareMesh } from '../engine/index.ts';
import { buildDesign, defaultSpec, filmFieldDiameter, validateSpec, writeGds } from '../engine/index.ts';
import { PROFILE } from '../config/profile.ts';
import { FILM_TYPES, GRID_TYPES } from '../content/catalog.ts';
import { NumberField } from '../components/NumberField.tsx';
import { ProvisionalBadge } from '../components/ProvisionalBadge.tsx';
import { Catalog } from './Catalog.tsx';
import { Preview } from './preview/Preview.tsx';
import { buildScene } from './preview/scene.ts';
import { downloadBytes, fileSlug } from './download.ts';
import { MeshSizeField } from './MeshSizeField.tsx';

// REVIEW: default hexagonal mesh = the "standard" hexagon of the mask 2 script
// (50 µm across flats + 9 µm bar = 59 µm centre spacing, ≈ 424 equivalent mesh).
const DEFAULT_HEX: HexMesh = { type: 'hex', pitch: 59, bar: 9 };
// REVIEW: starting values for parallel bars (not a catalog preset; presets come from a vendor datasheet).
const DEFAULT_BARS: BarsMesh = { type: 'bars', bar: 50, slot: 80 };

export function Designer() {
  const [spec, setSpec] = useState<DesignSpec>(defaultSpec);
  // Remember the parameters of each mesh type while the user switches between them.
  const meshMemory = useRef<{ square: SquareMesh; hex: HexMesh; bars: BarsMesh }>({
    square: spec.grid.mesh.type === 'square' ? spec.grid.mesh : { type: 'square', pitch: 125, bar: 40 },
    hex: DEFAULT_HEX,
    bars: DEFAULT_BARS,
  });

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

  const issueAt = (path: string) => issues.find((i) => i.path === path)?.message;
  const L = PROFILE.limits;
  const g = spec.grid;
  const f = spec.film;

  const update = (fn: (s: DesignSpec) => void) =>
    setSpec((prev) => {
      const next: DesignSpec = structuredClone(prev);
      fn(next);
      const m = next.grid.mesh;
      if (m.type === 'square') meshMemory.current.square = m;
      else if (m.type === 'hex') meshMemory.current.hex = m;
      else meshMemory.current.bars = m;
      return next;
    });

  const download = () => {
    if (!built) return;
    downloadBytes(writeGds(built.library), `${fileSlug(spec.name)}.gds`, 'application/octet-stream');
  };

  const holePitch = shown && shown.spec.film.type === 'round' ? shown.spec.film.diameter + shown.spec.film.spacing : 0;
  const stats = built?.stats;

  return (
    <div className="designer">
      <section className="designer-controls" aria-label="Design parameters">
        <div className="panel">
          <div className="field">
            <label htmlFor="design-name">Design name</label>
            <input id="design-name" type="text" value={spec.name} onChange={(e) => update((s) => (s.name = e.target.value))} />
          </div>
        </div>

        <div className="panel">
          <h2>Grid <ProvisionalBadge /></h2>
          <Catalog
            label="Grid type"
            entries={GRID_TYPES}
            selected={g.mesh.type}
            onSelect={(id) => update((s) => (s.grid.mesh = structuredClone(meshMemory.current[id as 'square' | 'hex' | 'bars'])))}
          />
          <div className="fields">
            <NumberField
              label="Grid diameter"
              value={g.diameter}
              range={L.gridDiameter}
              onChange={(v) => update((s) => (s.grid.diameter = v))}
              error={issueAt('grid.diameter')}
            />
            <NumberField
              label="Rim width"
              value={g.rimWidth}
              range={L.rimWidth}
              onChange={(v) => update((s) => (s.grid.rimWidth = v))}
              error={issueAt('grid.rimWidth')}
            />
          </div>
          <div className="fields fields-mesh">
            {g.mesh.type === 'bars' ? (
              <NumberField
                label="Slot width"
                value={g.mesh.slot}
                range={L.slotWidth}
                onChange={(v) => update((s) => s.grid.mesh.type === 'bars' && (s.grid.mesh.slot = v))}
                hint={`Bar pitch ${+(g.mesh.bar + g.mesh.slot).toFixed(2)} µm · open area ${Math.round((100 * g.mesh.slot) / (g.mesh.bar + g.mesh.slot))}%`}
                error={issueAt('grid.mesh.slot')}
              />
            ) : (
              <MeshSizeField
                key={g.mesh.type}
                mesh={g.mesh}
                pitchRange={g.mesh.type === 'square' ? L.squarePitch : L.hexPitch}
                pitchError={issueAt('grid.mesh.pitch')}
                onChange={(m) => update((s) => (s.grid.mesh = m))}
              />
            )}
            <NumberField
              label="Bar width"
              value={g.mesh.bar}
              range={L.meshBar}
              onChange={(v) => update((s) => (s.grid.mesh.bar = v))}
              error={issueAt('grid.mesh.bar')}
            />
          </div>
          <p className="note">Every grid gets an asymmetric orientation mark: two notches of different width in the rim.</p>
        </div>

        <div className="panel">
          <h2>Film <ProvisionalBadge /></h2>
          <Catalog
            label="Film type"
            entries={FILM_TYPES}
            selected={f.type}
            onSelect={(id) =>
              update((s) => {
                s.film = id === 'none' ? { type: 'none' } : { type: 'round', diameter: 2, spacing: 1, lattice: 'triangular' };
              })
            }
          />
          {f.type === 'round' && (
            <>
              <div className="fields">
                <NumberField
                  label="Hole diameter"
                  value={f.diameter}
                  range={L.holeDiameter}
                  step={0.1}
                  onChange={(v) => update((s) => s.film.type === 'round' && (s.film.diameter = v))}
                  error={issueAt('film.diameter')}
                />
                <NumberField
                  label="Spacing (edge to edge)"
                  value={f.spacing}
                  range={L.holeSpacing}
                  step={0.1}
                  onChange={(v) => update((s) => s.film.type === 'round' && (s.film.spacing = v))}
                  error={issueAt('film.spacing')}
                />
                <div className="field">
                  <label htmlFor="lattice">Lattice</label>
                  <select
                    id="lattice"
                    value={f.lattice}
                    onChange={(e) => update((s) => s.film.type === 'round' && (s.film.lattice = e.target.value as 'triangular' | 'square'))}
                  >
                    <option value="triangular">Triangular (as reference masks)</option>
                    <option value="square">Square</option>
                  </select>
                  <span className="field-help">Pitch {+(f.diameter + f.spacing).toFixed(3)} µm</span>
                </div>
              </div>
              <p className="note">
                R{+f.diameter.toFixed(2)}/{+f.spacing.toFixed(2)}. Holes extend {PROFILE.holeFieldMargin} µm beyond the
                grid edge ({+filmFieldDiameter(spec, PROFILE).toFixed(1)} µm field), so they still reach the rim if the
                layers are slightly misaligned. This margin is a process setting.
              </p>
            </>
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
        </div>
      </section>

      <section className="designer-output" aria-label="Preview and download">
        {scene ? <Preview scene={scene} holePitch={holePitch} /> : <div className="preview preview-empty">No valid design yet.</div>}

        <div className="panel">
          <h2>Summary</h2>
          {stats ? (
            <dl className="stats">
              <dt>Grids on wafer</dt>
              <dd>{stats.gridCount}</dd>
              <dt>Alignment marks</dt>
              <dd>
                {built!.wafer.marks.length} windows
                {built!.wafer.removedForMarks > 0
                  ? ` · ${built!.wafer.removedForMarks} grids removed to make room`
                  : ' · no grids removed'}
              </dd>
              {built!.struts && (
                <>
                  <dt>Release struts</dt>
                  <dd>
                    {built!.struts.bridges} bridges · {built!.struts.spokes} spokes
                    {built!.struts.skipped > 0 ? ` · ${built!.struts.skipped} spokes skipped` : ''}
                  </dd>
                </>
              )}
              <dt>{g.mesh.type === 'bars' ? 'Open slots per grid' : 'Windows per grid'}</dt>
              <dd>{stats.windowsPerGrid.toLocaleString()}</dd>
              <dt>Open area</dt>
              <dd>
                {(100 * stats.openAreaFractionInsideRim).toFixed(1)} % inside the rim ·{' '}
                {(100 * stats.openAreaFraction).toFixed(1)} % of the grid
              </dd>
              <dt>Holes per grid</dt>
              <dd>{stats.holesPerGrid.toLocaleString()}</dd>
              <dt>Holes on wafer</dt>
              <dd>{stats.holesOnWafer.toLocaleString()}</dd>
            </dl>
          ) : (
            <ul className="issues" role="alert">
              {issues.map((i) => (
                <li key={i.path + i.message}>
                  <code>{i.path}</code> {i.message}
                </li>
              ))}
            </ul>
          )}
          <p className="note">Design checks (min feature, spacing, slivers, connectivity) come next.</p>
          <div className="actions">
            <button type="button" className="primary" disabled={!built} onClick={download}>
              Download GDS
            </button>
            <ProvisionalBadge />
          </div>
        </div>
      </section>
    </div>
  );
}
