import { useEffect, useId, useState } from 'react';
import type { Range } from '../engine/index.ts';

interface Props {
  label: string;
  value: number;
  onChange: (v: number) => void;
  range: Range;
  unit?: string;
  step?: number;
  hint?: string;
  error?: string;
}

/**
 * Number input limited to a process-profile range. The text is edited
 * freely; the value is committed only when it parses and is inside the range.
 */
export function NumberField({ label, value, onChange, range, unit = 'µm', step = 1, hint, error }: Props) {
  const id = useId();
  const [text, setText] = useState(fmt(value));
  useEffect(() => setText((t) => (Number(t) === value ? t : fmt(value))), [value]);

  const parsed = Number(text.replace(',', '.'));
  const valid = text.trim() !== '' && Number.isFinite(parsed);
  const outOfRange = valid && (parsed < range.min || parsed > range.max);
  const message = !valid ? 'Enter a number' : outOfRange ? `Allowed: ${range.min}–${range.max} ${unit}` : error;

  return (
    <div className={`field${message ? ' field-invalid' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <div className="field-input">
        <input
          id={id}
          type="number"
          inputMode="decimal"
          min={range.min}
          max={range.max}
          step={step}
          value={text}
          aria-invalid={!!message}
          aria-describedby={message ?? hint ? `${id}-help` : undefined}
          onChange={(e) => {
            setText(e.target.value);
            const v = Number(e.target.value);
            if (e.target.value.trim() !== '' && Number.isFinite(v) && v >= range.min && v <= range.max) onChange(v);
          }}
          onBlur={() => setText(fmt(value))}
        />
        <span className="unit">{unit}</span>
      </div>
      {(message ?? hint) && (
        <span className="field-help" id={`${id}-help`}>
          {message ?? hint}
        </span>
      )}
    </div>
  );
}

function fmt(v: number): string {
  return String(+v.toFixed(4));
}
