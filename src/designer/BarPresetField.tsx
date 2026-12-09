import { useId } from 'react';
import type { BarsMesh } from '../engine/index.ts';
import { BAR_PRESETS } from '../content/mesh-presets.ts';

interface Props {
  mesh: BarsMesh;
  onChange: (m: BarsMesh) => void;
}

/**
 * Catalog parallel bar grid (R100 / R200 / R300) or Custom. A preset sets the
 * slot and bar widths; editing either afterwards shows "Custom".
 */
export function BarPresetField({ mesh, onChange }: Props) {
  const id = useId();
  const match = BAR_PRESETS.find((p) => p.slot === mesh.slot && p.bar === mesh.bar);
  const select = (value: string) => {
    const p = BAR_PRESETS.find((x) => x.code === value);
    if (p) onChange({ type: 'bars', slot: p.slot, bar: p.bar });
  };
  return (
    <div className="field">
      <label htmlFor={id}>Catalog grid</label>
      <select id={id} value={match?.code ?? 'custom'} onChange={(e) => select(e.target.value)} aria-describedby={`${id}-note`}>
        {BAR_PRESETS.map((p) => (
          <option key={p.code} value={p.code}>
            {p.code} ({p.slot} µm slots, {p.bar} µm bars)
          </option>
        ))}
        <option value="custom">Custom</option>
      </select>
      <span className="field-help" id={`${id}-note`}>
        {match ? (match.note ? `${match.code}: ${match.note}` : `${match.code} from the EMS / Veco catalog`) : 'Set the slot and bar widths below'}
      </span>
    </div>
  );
}
