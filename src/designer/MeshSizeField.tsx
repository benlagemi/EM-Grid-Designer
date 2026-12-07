import { useId, useState } from 'react';
import type { HexMesh, Range, SquareMesh } from '../engine/index.ts';
import { MESH_CONVENTION_UM, latticeOpenFraction, meshWindow } from '../engine/index.ts';
import { SQUARE_MESH_PRESETS } from '../content/mesh-presets.ts';
import { NumberField } from '../components/NumberField.tsx';

interface Props {
  mesh: SquareMesh | HexMesh;
  onChange: (m: SquareMesh | HexMesh) => void;
  pitchRange: Range;
  pitchError?: string;
}

const fmt = (v: number, d = 1) => String(+v.toFixed(d));

/**
 * Mesh size dropdown (catalog sizes + Custom). Square mesh: pitch = catalog
 * pitch, and the preset also sets the catalog bar width. Hexagonal mesh: the
 * same sizes as "equivalent mesh" (centre spacing = catalog pitch); the bar
 * width is kept.
 */
export function MeshSizeField({ mesh, onChange, pitchRange, pitchError }: Props) {
  const id = useId();
  const hex = mesh.type === 'hex';
  const matching = SQUARE_MESH_PRESETS.find((p) => p.pitch === mesh.pitch);
  const [custom, setCustom] = useState(!matching);
  const selected = custom || !matching ? 'custom' : String(matching.mesh);

  const select = (value: string) => {
    if (value === 'custom') {
      setCustom(true);
      return;
    }
    const p = SQUARE_MESH_PRESETS.find((x) => String(x.mesh) === value)!;
    setCustom(false);
    if (hex) onChange({ ...mesh, pitch: p.pitch, bar: Math.min(mesh.bar, p.pitch - 1) });
    else onChange({ type: 'square', pitch: p.pitch, bar: p.bar });
  };

  const window = meshWindow(mesh);
  const open = Math.round(100 * latticeOpenFraction(mesh));
  const equivalent = MESH_CONVENTION_UM / mesh.pitch;
  const summary = hex
    ? `Centre spacing ${fmt(mesh.pitch)} µm · hexagon ${fmt(window)} µm across flats · open area ${open}%`
    : `Pitch ${fmt(mesh.pitch)} µm · window ${fmt(window)} µm · open area ${open}%`;

  return (
    <div className="mesh-size">
      <div className="field">
        <label htmlFor={id}>{hex ? 'Equivalent mesh' : 'Mesh size'}</label>
        <select id={id} value={selected} onChange={(e) => select(e.target.value)} aria-describedby={`${id}-summary`}>
          {SQUARE_MESH_PRESETS.map((p) => (
            <option key={p.mesh} value={p.mesh}>
              {p.mesh} mesh
            </option>
          ))}
          <option value="custom">Custom</option>
        </select>
        <span className="field-help" id={`${id}-summary`}>
          {summary}
        </span>
      </div>
      {selected === 'custom' && (
        <NumberField
          label={hex ? 'Centre spacing' : 'Pitch'}
          value={mesh.pitch}
          range={pitchRange}
          step={0.5}
          onChange={(v) => onChange({ ...mesh, pitch: v })}
          hint={`≈ ${fmt(equivalent, 0)} mesh (${MESH_CONVENTION_UM} / pitch)`}
          error={pitchError}
        />
      )}
    </div>
  );
}
