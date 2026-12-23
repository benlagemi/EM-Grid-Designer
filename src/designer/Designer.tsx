import { useEffect, useMemo, useRef, useState } from 'react';
import type { ControlId, DesignSpec, Fabrication, FilmSpec, FilmType, GridDesign, Mesh, MeshType } from '../engine/index.ts';
import {
  MAX_DESIGNS,
  FABRICATIONS,
  frameDefaultsFor,
  defaultFilm,
  defaultMesh,
  defaultFilmTypeFor,
  filmControls,
  filmLattice,
  fitFilmToMesh,
  hasBars,
  meshWindow,
  openingsLabel,
  meshControls,
  defaultSpec,
  designLetter,
  describeSpokes,
  radialLayout,
  holeGap,
  holeSize,
  isHoleFilm,
  labelTexts,
  loadSpec,
  summarize,
  validateSpec,
} from '../engine/index.ts';
import { PROFILE } from '../config/profile.ts';
import { FILM_TYPES, GRID_TYPES } from '../content/catalog.ts';
import { NumberField } from '../components/NumberField.tsx';
import { InfoPopover } from '../components/InfoPopover.tsx';
import { FABRICATION_LABELS, FRAME_SECTION, fabricationInfo, filmSectionInfo, gridSectionInfo, maskPlateInfo, waferSectionInfo } from '../content/sections.ts';
import { setLastFabrication } from './fabrication.ts';
import { allowedLine } from './allowed.ts';
import { Catalog } from './Catalog.tsx';
import { Preview } from './preview/Preview.tsx';
import { useEngine } from './worker/useEngine.ts';
import type { FileKind } from './worker/protocol.ts';
import { downloadBytes, fileSlug } from './download.ts';
import { MeshSizeField } from './MeshSizeField.tsx';
import { BarPresetField } from './BarPresetField.tsx';
import { PresetField } from './PresetField.tsx';
import { FILM_SLOT_PRESETS, HOLE_GRID_PRESETS, SLOT_GRID_PRESETS } from '../content/mesh-presets.ts';
import { CheckStatus, ChecksPanel } from './ChecksPanel.tsx';
import { href } from '../pages/routes.ts';
import { lypColours, useLayerColours } from './layerColours.ts';
import { LYP_INFO } from '../content/layer-colours.ts';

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
  // The engine (build, wafer field, checks, preview data, files) runs in a Web
  // Worker; the preview and summary show its latest finished build.
  const engine = useEngine(spec, issues.length === 0);
  const shown = engine.shown;
  const scene = shown?.scene ?? null;
  const summary = shown?.summary ?? null;
  const checks = shown?.checks ?? null;
  const canDownload = issues.length === 0;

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
        // No stale film values: e.g. the hole-free centre goes off on meshes without regular windows.
        d.film = fitFilmToMesh(d.film, d.grid.mesh);
        const mem = (memory.current[k] ??= memoryFor(d));
        mem.mesh[d.grid.mesh.type] = d.grid.mesh;
        mem.film[d.film.type] = d.film;
      });
      return next;
    });
  /** Edit the active design. */
  const updateDesign = (fn: (d: GridDesign) => void) => update((s) => fn(s.designs[a]));

  // The route sets the frame defaults (ring and plate labels on for photomask,
  // off for direct write); the user can still change them afterwards.
  const setFabrication = (f: Fabrication) =>
    update((s) => {
      if (s.fabrication === f) return;
      s.fabrication = f;
      Object.assign(s.wafer.frame, frameDefaultsFor(f));
    });
  // The protocol page opens on the tab of the route chosen here.
  useEffect(() => setLastFabrication(spec.fabrication), [spec.fabrication]);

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
        if (!hasBars(m)) return null;
        return (
          <NumberField
            key={id}
            label={m.type === 'radial' ? 'Ring and spoke width' : 'Bar width'}
            value={m.bar}
            range={L.meshBar}
            onChange={(v) => updateDesign((d) => hasBars(d.grid.mesh) && (d.grid.mesh.bar = v))}
            error={issueAt(at('grid.mesh.bar'))}
          />
        );
      case 'slot-grid-preset':
        if (m.type !== 'slot') return null;
        return (
          <PresetField
            key={id}
            label="Catalog slot"
            options={SLOT_GRID_PRESETS.map((p) => ({ value: p.code, label: p.code }))}
            current={SLOT_GRID_PRESETS.find((p) => p.length === m.length && p.width === m.width)?.code ?? null}
            help={SLOT_GRID_PRESETS.some((p) => p.length === m.length && p.width === m.width) ? `${m.length} × ${m.width} µm` : undefined}
            onPick={(v) => {
              const p = SLOT_GRID_PRESETS.find((x) => x.code === v);
              if (p) updateDesign((d) => (d.grid.mesh = { type: 'slot', length: p.length, width: p.width }));
            }}
          />
        );
      case 'opening-length':
      case 'opening-width':
        if (m.type !== 'slot') return null;
        return (
          <NumberField
            key={id}
            label={id === 'opening-length' ? 'Slot length (horizontal)' : 'Slot width'}
            value={id === 'opening-length' ? m.length : m.width}
            range={L.gridOpening}
            step={10}
            onChange={(v) =>
              updateDesign((d) => {
                if (d.grid.mesh.type !== 'slot') return;
                if (id === 'opening-length') d.grid.mesh.length = v;
                else d.grid.mesh.width = v;
              })
            }
            error={issueAt(at(`grid.mesh.${id === 'opening-length' ? 'length' : 'width'}`))}
          />
        );
      case 'hole-grid-preset':
        if (m.type !== 'hole') return null;
        return (
          <PresetField
            key={id}
            label="Catalog opening"
            options={HOLE_GRID_PRESETS.map((dia) => ({ value: String(dia), label: `${dia} µm` }))}
            current={HOLE_GRID_PRESETS.includes(m.diameter) ? String(m.diameter) : null}
            onPick={(v) => updateDesign((d) => (d.grid.mesh = { type: 'hole', diameter: Number(v) }))}
          />
        );
      case 'opening-diameter':
        if (m.type !== 'hole') return null;
        return (
          <NumberField
            key={id}
            label="Opening diameter"
            value={m.diameter}
            range={L.gridOpening}
            step={10}
            onChange={(v) => updateDesign((d) => d.grid.mesh.type === 'hole' && (d.grid.mesh.diameter = v))}
            error={issueAt(at('grid.mesh.diameter'))}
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
              <option value="triangular">Triangular</option>
              <option value="square">Square</option>
            </select>
          </div>
        );
      case 'film-slot-preset':
        if (f.type !== 'slots') return null;
        return (
          <PresetField
            key={id}
            label="Slot pattern"
            options={FILM_SLOT_PRESETS.map((p, k) => ({ value: String(k), label: p.label }))}
            current={(() => {
              const k = FILM_SLOT_PRESETS.findIndex((p) => p.width === f.width && p.length === f.length && p.pitchX === f.pitchX && p.pitchY === f.pitchY);
              return k >= 0 ? String(k) : null;
            })()}
            help={
              FILM_SLOT_PRESETS.some((p) => p.width === f.width && p.length === f.length && p.pitchX === f.pitchX && p.pitchY === f.pitchY)
                ? `${f.width} × ${f.length} µm slots at ${f.pitchX} × ${f.pitchY} µm`
                : undefined
            }
            onPick={(v) => {
              const p = FILM_SLOT_PRESETS[Number(v)];
              updateDesign((d) => {
                if (d.film.type !== 'slots') return;
                Object.assign(d.film, { width: p.width, length: p.length, pitchX: p.pitchX, pitchY: p.pitchY });
              });
            }}
          />
        );
      case 'film-slot-width':
      case 'film-slot-length':
      case 'film-slot-pitch-x':
      case 'film-slot-pitch-y': {
        if (f.type !== 'slots') return null;
        const key = ({ 'film-slot-width': 'width', 'film-slot-length': 'length', 'film-slot-pitch-x': 'pitchX', 'film-slot-pitch-y': 'pitchY' } as const)[id];
        const label = { width: 'Slot width', length: 'Slot length', pitchX: 'Pitch x (between columns)', pitchY: 'Pitch y (along a column)' }[key];
        const range = key === 'width' ? L.filmSlotWidth : key === 'length' ? L.filmSlotLength : L.filmSlotPitch;
        const gap = holeGap(f);
        const hint =
          key === 'pitchX'
            ? `Foil between columns ${+(f.pitchX - f.width).toFixed(3)} µm${f.lattice === 'offset' && gap < Math.min(f.pitchX - f.width, f.pitchY - f.length) ? ` · to the shifted column ${+gap.toFixed(3)} µm` : ''}`
            : key === 'pitchY'
              ? `Foil between slots ${+(f.pitchY - f.length).toFixed(3)} µm`
              : undefined;
        return (
          <NumberField
            key={id}
            label={label}
            value={f[key]}
            range={range}
            step={0.1}
            onChange={(v) => updateDesign((d) => d.film.type === 'slots' && (d.film[key] = v))}
            hint={hint}
            error={issueAt(at(`film.${key}`))}
          />
        );
      }
      case 'slot-lattice':
        if (f.type !== 'slots') return null;
        return (
          <div className="field" key={id}>
            <label htmlFor="slot-lattice">Lattice</label>
            <select
              id="slot-lattice"
              value={f.lattice}
              onChange={(e) => updateDesign((d) => d.film.type === 'slots' && (d.film.lattice = e.target.value as 'offset' | 'rectangular'))}
            >
              <option value="offset">Offset columns</option>
              <option value="rectangular">Rectangular</option>
            </select>
          </div>
        );
      case 'clear-center': {
        if (!isHoleFilm(f) || (m.type !== 'square' && m.type !== 'hex')) return null;
        const on = f.clearCenter > 0;
        const what = f.type === 'slots' ? 'slots' : 'holes';
        return (
          <div className="field clear-center-field" key={id}>
            <label className="toggle">
              <input
                type="checkbox"
                checked={on}
                onChange={(e) =>
                  updateDesign((d) => {
                    if (!isHoleFilm(d.film)) return;
                    // REVIEW: switching on starts at about 2/3 of the window (mask 1 design 2: 35 of 51 µm).
                    d.film.clearCenter = e.target.checked ? Math.round((2 / 3) * meshWindow(m)) : 0;
                  })
                }
              />
              No {what} in window centres
            </label>
            {on && (
              <NumberField
                label={m.type === 'hex' ? 'Hole-free centre (across flats)' : 'Hole-free centre (side)'}
                value={f.clearCenter}
                range={L.clearCenter}
                onChange={(v) => updateDesign((d) => isHoleFilm(d.film) && (d.film.clearCenter = v))}
                hint={`Window ${+meshWindow(m).toFixed(3)} µm`}
                error={issueAt(at('film.clearCenter'))}
              />
            )}
          </div>
        );
      }
      case 'opening-offset':
        if (f.type !== 'bare') return null;
        return (
          <NumberField
            key={id}
            label={g.mesh.type === 'slot' || g.mesh.type === 'hole' ? 'Opening offset' : 'Window opening offset'}
            value={f.openingOffset}
            range={L.openingOffset}
            step={0.5}
            onChange={(v) => updateDesign((d) => d.film.type === 'bare' && (d.film.openingOffset = v))}
            error={issueAt(at('film.openingOffset'))}
          />
        );
      default:
        return null;
    }
  };

  // Files are written in the worker from the current settings.
  const [preparing, setPreparing] = useState<FileKind | null>(null);
  const [layerColours, setLayerColours] = useLayerColours();
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const download = async (which: FileKind) => {
    if (!canDownload || preparing) return;
    setPreparing(which);
    setDownloadError(null);
    try {
      const f = await engine.file(spec, which, fileSlug(spec.name), lypColours(layerColours));
      downloadBytes(f.data, f.name, f.mime);
    } catch (e) {
      setDownloadError(`Download failed: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setPreparing(null);
    }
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
  const holePitch = shownFilm && isHoleFilm(shownFilm) ? Math.max(filmLattice(shownFilm).px, filmLattice(shownFilm).py) : 0;
  const stats = summary?.stats;
  // Summary table: "Windows", "Slots" for parallel bars, "Openings" for slot and hole grids.
  const slotKinds = [...new Set(spec.designs.map((d) => openingsLabel(d.grid.mesh.type, 2).replace(/^\S+ /, '')))];
  const openingsHeading = slotKinds.map((k, i) => (i ? k : k[0].toUpperCase() + k.slice(1))).join(' / ');

  return (
    <div className="designer">
      <section className="designer-left" aria-label="Design and grid">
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
          </div>
          <div className="field sector-field">
            <span className="field-label" id="fabrication-label">
              Fabrication <InfoPopover title="Fabrication" paragraphs={fabricationInfo()} />
            </span>
            <div className="segmented" role="radiogroup" aria-labelledby="fabrication-label">
              {FABRICATIONS.map((f) => (
                <button
                  key={f}
                  type="button"
                  role="radio"
                  aria-checked={spec.fabrication === f}
                  className={spec.fabrication === f ? 'on' : ''}
                  onClick={() => setFabrication(f)}
                >
                  {FABRICATION_LABELS[f]}
                </button>
              ))}
            </div>
          </div>
          {n > 1 && (
            <div className="design-tabs" role="tablist" aria-label="Design to edit">
              {spec.designs.map((d, k) => (
                <button key={k} type="button" role="tab" aria-selected={k === a} className={k === a ? 'on' : ''} onClick={() => setActive(k)}>
                  <span className={`swatch swatch-design-${designLetter(k).toLowerCase()}`} /> {designLetter(k)}: {d.name}
                  {summary?.designs[k] ? ` (${summary.designs[k].stats.gridCount})` : ''}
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
            Grid{n > 1 ? ` (design ${designLetter(a)})` : ''} <InfoPopover title="Grid" paragraphs={gridSectionInfo(PROFILE)} />
          </h2>
          <Catalog
            label="Grid type"
            entries={GRID_TYPES}
            extraInfo={(id) => allowedLine('mesh', id, PROFILE)}
            selected={g.mesh.type}
            onSelect={(id) =>
              updateDesign((d) => {
                const type = id as MeshType;
                const before = d.grid.mesh.type;
                d.grid.mesh = structuredClone(memory.current[a]?.mesh[type] ?? defaultMesh(type));
                // Slot and hole grids start bare (a thin foil is unlikely to span the opening).
                const filmType = defaultFilmTypeFor(type);
                if (filmType && before !== type && d.film.type !== filmType) {
                  d.film = structuredClone(memory.current[a]?.film[filmType] ?? defaultFilm(filmType));
                }
              })
            }
          />
          <div className="fields">
            <NumberField
              label="Grid diameter"
              value={g.diameter}
              range={L.gridDiameter}
              onChange={(v) => update((s) => s.designs.forEach((d) => (d.grid.diameter = v)))}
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
            {(issueAt('institution') || !spec.institution) && (
              <span className="field-help">{issueAt('institution') ?? 'No side indicator'}</span>
            )}
          </div>
        </div>

      </section>

      <section className="designer-checks" aria-label="Design checks">
        {checks && <ChecksPanel checks={checks} />}
      </section>

      <section className="designer-centre" aria-label="Preview">
        {scene ? (
          <Preview
            scene={scene}
            holePitch={holePitch}
            busy={engine.busy}
            colours={layerColours}
            onColours={setLayerColours}
            slow={engine.slow}
            toolbarEnd={
              <>
                {checks && <CheckStatus checks={checks} />}
                <button
                  type="button"
                  className="primary toolbar-download"
                  disabled={!canDownload || preparing !== null}
                  onClick={() => download('gds')}
                  aria-label="Download GDSII (.gds)"
                  title="Download GDSII (.gds)"
                >
                  <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M8 2v8M4.5 6.5 8 10l3.5-3.5M3 13.5h10" />
                  </svg>
                  GDSII (.gds)
                </button>
              </>
            }
          />
        ) : (
          <div className="preview preview-empty" role="status">
            {issues.length ? 'No valid design yet.' : engine.error ? 'The preview could not be built.' : 'Building the preview…'}
          </div>
        )}
      </section>

      <section className="designer-right" aria-label="Film, wafer and downloads">
        <div className="panel">
          <h2>
            Film{n > 1 ? ` (design ${designLetter(a)})` : ''} <InfoPopover title="Film" paragraphs={filmSectionInfo(PROFILE)} />
          </h2>
          <Catalog
            label="Film type"
            entries={FILM_TYPES}
            extraInfo={(id) => allowedLine('film', id, PROFILE)}
            tags={f.type === 'round' ? { round: `R${+f.diameter.toFixed(2)}/${+f.spacing.toFixed(2)}` } : undefined}
            selected={f.type}
            onSelect={(id) =>
              updateDesign((d) => {
                const type = id as FilmType;
                d.film = structuredClone(memory.current[a]?.film[type] ?? defaultFilm(type));
              })
            }
          />
          {filmControls(f, g.mesh).length > 0 && <div className="fields">{filmControls(f, g.mesh).map((c) => control(c))}</div>}
        </div>

        <div className="panel">
          <h2>
            Wafer <InfoPopover title="Wafer" paragraphs={waferSectionInfo(PROFILE)} />
          </h2>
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
            </div>
            <NumberField
              label="Grid spacing on wafer"
              value={spec.wafer.pitch}
              range={L.waferPitch}
              onChange={(v) => update((s) => (s.wafer.pitch = v))}
              error={issueAt('wafer.pitch')}
            />
          </div>
          <details className="plate-options">
            <summary>
              {FRAME_SECTION[spec.fabrication]}
              <span className="summary-info" onClick={(e) => e.preventDefault()}>
                <InfoPopover title={FRAME_SECTION[spec.fabrication]} paragraphs={maskPlateInfo(PROFILE, spec.fabrication)} />
              </span>
            </summary>
          <div className="checks-row">
            <label className="toggle">
              <input type="checkbox" checked={spec.wafer.frame.ring} onChange={(e) => update((s) => (s.wafer.frame.ring = e.target.checked))} />
              Frame ring
            </label>
            <label className="toggle">
              <input type="checkbox" checked={spec.wafer.frame.labels} onChange={(e) => update((s) => (s.wafer.frame.labels = e.target.checked))} />
              Layer labels
            </label>
          </div>
          {spec.wafer.frame.labels && (
            <div className="fields fields-labels">
              <div className={`field${issueAt('wafer.frame.layer1Label') ? ' field-invalid' : ''}`}>
                <label htmlFor="label-1">Layer 1 label</label>
                <input
                  id="label-1"
                  type="text"
                  value={spec.wafer.frame.layer1Label}
                  placeholder={labelTexts(spec)[0]}
                  onChange={(e) => update((s) => (s.wafer.frame.layer1Label = e.target.value))}
                />
                {issueAt('wafer.frame.layer1Label') && <span className="field-help">{issueAt('wafer.frame.layer1Label')}</span>}
              </div>
              <div className={`field${issueAt('wafer.frame.layer2Label') ? ' field-invalid' : ''}`}>
                <label htmlFor="label-2">Layer 2 label</label>
                <input
                  id="label-2"
                  type="text"
                  value={spec.wafer.frame.layer2Label}
                  placeholder={labelTexts(spec)[1]}
                  onChange={(e) => update((s) => (s.wafer.frame.layer2Label = e.target.value))}
                />
                {issueAt('wafer.frame.layer2Label') && <span className="field-help">{issueAt('wafer.frame.layer2Label')}</span>}
              </div>
            </div>
          )}
          {summary?.labelIssue && <p className="issues">Labels: {summary.labelIssue}.</p>}
          </details>
        </div>

        {/* Output panels: in the page flow (no scroll box of their own). */}
        <div className="panel">
          <h2>Summary</h2>
          {stats && summary ? (
            <>
              <dl className="stats">
                <dt>Grids on wafer</dt>
                <dd>
                  {stats.gridCount}
                  {n > 1 ? ` (${summary.designs.map((d, k) => `${designLetter(k)} ${d.stats.gridCount}`).join(', ')})` : ''}
                </dd>
                <dt>Alignment marks</dt>
                <dd>
                  {summary.marks}
                  {summary.removedForMarks > 0 ? ` · ${summary.removedForMarks} grids removed to make room` : ''}
                </dd>
                {summary.struts && (
                  <>
                    <dt>Release struts</dt>
                    <dd>
                      {summary.struts.bridges} bridges · {summary.struts.spokes} spokes
                      {summary.struts.skipped > 0 ? ` · ${summary.struts.skipped} spokes skipped` : ''}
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
                    <th scope="col">{openingsHeading} per grid</th>
                    <th scope="col">Open area inside rim</th>
                    <th scope="col">Holes per grid</th>
                    {n > 1 && <th scope="col">ID dots</th>}
                  </tr>
                </thead>
                <tbody>
                  {summary.designs.map((d, k) => (
                    <tr key={k}>
                      {n > 1 && (
                        <th scope="row">
                          {designLetter(k)}: {spec.designs[k]?.name}
                        </th>
                      )}
                      <td>{d.stats.windowsPerGrid.toLocaleString()}</td>
                      <td>{(100 * d.stats.openAreaFractionInsideRim).toFixed(1)} %</td>
                      <td>{d.stats.holesPerGrid.toLocaleString()}</td>
                      {n > 1 && <td>{d.idDots / PROFILE.designId.anglesDeg.length} per group</td>}
                    </tr>
                  ))}
                </tbody>
              </table>
              {n > 1 && summary.sectorLineGap < 50 && (
                <p className="issues">A grid sits on a sector line ({summary.sectorLineGap.toFixed(0)} µm away); its design is ambiguous.</p>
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
            <button type="button" className="primary" disabled={!canDownload || preparing !== null} onClick={() => download('gds')}>
              {preparing === 'gds' ? 'Preparing…' : 'Download GDSII (.gds)'}
            </button>
            <button type="button" className="secondary" disabled={!canDownload || preparing !== null} onClick={() => download('zip')}>
              Download all (.zip)
            </button>
            {checks && summarize(checks).fail > 0 && <span className="issues">Failed checks below</span>}
            {preparing && preparing !== 'gds' && <span className="muted">Preparing {preparing === 'zip' ? 'the bundle' : 'the file'}…</span>}
            {downloadError && <span className="issues" role="alert">{downloadError}</span>}
            {engine.error && <span className="issues" role="alert">Engine error: {engine.error}</span>}
          </div>
        </div>
        <div className="panel downloads">
          <h2>Other files</h2>
          <ul className="download-list">
            <li>
              <button type="button" className="link-button" disabled={!canDownload || preparing !== null} onClick={() => download('csv')}>
                Grid manifest (.csv)
              </button>
            </li>
            <li>
              <button type="button" className="link-button" disabled={!canDownload || preparing !== null} onClick={() => download('json')}>
                Design spec (.json)
              </button>
              , reload with Load design
            </li>
            <li>
              <button type="button" className="link-button" disabled={!canDownload || preparing !== null} onClick={() => download('txt')}>
                Methods paragraph (.txt)
              </button>
              , process in the <a href={`${href('/protocol')}?route=${spec.fabrication}`}>Fabrication protocol</a>
            </li>
            <li>
              <button type="button" className="link-button" disabled={!canDownload || preparing !== null} onClick={() => download('lyp')}>
                KLayout layer colours (.lyp)
              </button>{' '}
              <InfoPopover title="KLayout layer colours (.lyp)" paragraphs={LYP_INFO} />
            </li>
          </ul>
        </div>
      </section>
    </div>
  );
}
