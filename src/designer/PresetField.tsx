import { useId } from 'react';

export interface PresetOption {
  value: string;
  label: string;
}

interface Props {
  label: string;
  options: PresetOption[];
  /** The option matching the current values, or null (shows "Custom"). */
  current: string | null;
  onPick: (value: string) => void;
  /** Take a whole row of the fields grid (long option names). */
  wide?: boolean;
}

/**
 * Catalog or mask preset, or Custom. A preset sets several values; editing
 * any of them afterwards shows "Custom".
 */
export function PresetField({ label, options, current, onPick, wide }: Props) {
  const id = useId();
  return (
    <div className={`field${wide ? ' field-wide' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <select id={id} value={current ?? 'custom'} onChange={(e) => e.target.value !== 'custom' && onPick(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
        <option value="custom">Custom</option>
      </select>
    </div>
  );
}
