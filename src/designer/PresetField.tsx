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
  /** Helper line under the dropdown: the chosen preset's dimensions. */
  help?: string;
}

/**
 * Catalog or mask preset, or Custom. A preset sets several values; editing
 * any of them afterwards shows "Custom".
 */
export function PresetField({ label, options, current, onPick, help }: Props) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <select
        id={id}
        value={current ?? 'custom'}
        onChange={(e) => e.target.value !== 'custom' && onPick(e.target.value)}
        aria-describedby={help ? `${id}-help` : undefined}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
        <option value="custom">Custom</option>
      </select>
      {help && (
        <span className="field-help" id={`${id}-help`}>
          {help}
        </span>
      )}
    </div>
  );
}
