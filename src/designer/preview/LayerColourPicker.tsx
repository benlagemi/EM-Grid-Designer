import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { DEFAULT_LAYER_COLOURS, LAYER1_COLOURS, LAYER2_COLOURS, LAYER_COLOUR_TEXT as T } from '../../content/layer-colours.ts';
import { layer1, layer2, pairAllowed, type LayerColourChoice } from '../layerColours.ts';

interface Props {
  layer: 'holes' | 'mesh';
  /** "Layer 1 holes" / "Layer 2 mesh". */
  label: string;
  value: LayerColourChoice;
  onChange: (c: LayerColourChoice) => void;
}

const WIDTH = 232;
const MARGIN = 8;

/**
 * Swatch button next to a layer toggle: opens a small popover with the
 * layer's colours (a radio group). Colours that would be too close to the
 * other layer's colour are disabled. Closes on Escape, outside click, scroll
 * or resize, like the (i) popovers.
 */
export function LayerColourPicker({ layer, label, value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; top: number; width: number } | null>(null);
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLSpanElement>(null);
  const colours = layer === 'holes' ? LAYER1_COLOURS : LAYER2_COLOURS;
  const otherName = layer === 'holes' ? layer2(value.mesh)?.name : layer1(value.holes)?.name;
  const choose = (cid: string) => onChange(layer === 'holes' ? { ...value, holes: cid } : { ...value, mesh: cid });
  const allowed = (cid: string) => (layer === 'holes' ? pairAllowed(cid, value.mesh) : pairAllowed(value.holes, cid));
  const current = value[layer];
  const isDefault = value.holes === DEFAULT_LAYER_COLOURS.holes && value.mesh === DEFAULT_LAYER_COLOURS.mesh;

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const r = buttonRef.current.getBoundingClientRect();
    const width = Math.min(WIDTH, window.innerWidth - 2 * MARGIN);
    const left = Math.min(Math.max(MARGIN, r.left), window.innerWidth - width - MARGIN);
    setPos({ left, top: r.bottom + 6, width });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        buttonRef.current?.focus();
      }
    };
    const onDown = (e: PointerEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onDown);
    window.addEventListener('scroll', close, true);
    window.addEventListener('resize', close);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onDown);
      window.removeEventListener('scroll', close, true);
      window.removeEventListener('resize', close);
    };
  }, [open]);

  // Focus the chosen swatch once the popover is placed (no scroll: a scroll closes it).
  useEffect(() => {
    if (open && pos) listRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')?.focus({ preventScroll: true });
  }, [open, pos]);

  // Arrow keys move between the enabled swatches (radio group).
  const onListKey = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    e.preventDefault();
    const ids = colours.map((c) => c.id).filter(allowed);
    const next = ids[(ids.indexOf(current) + step + ids.length) % ids.length];
    choose(next);
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLButtonElement>(`[data-id="${next}"]`)?.focus({ preventScroll: true }));
  };

  const swatchStyle = (c: { light: string; dark: string }) => ({ '--c-light': c.light, '--c-dark': c.dark }) as CSSProperties;
  const name = T.pick(label);

  return (
    <span className="colour-picker" ref={ref}>
      <button
        ref={buttonRef}
        type="button"
        className="colour-button"
        aria-label={`${name}: ${colours.find((c) => c.id === current)?.name}`}
        title={name}
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
      >
        <span className={`swatch swatch-${layer}`} />
        <span className="colour-caret" aria-hidden="true">
          ▾
        </span>
      </button>
      {open && pos && (
        <span className="info-popover colour-popover" id={id} role="dialog" aria-label={name} style={pos}>
          <strong>{name}</strong>
          <span className="colour-swatches" role="radiogroup" aria-label={name} ref={listRef} onKeyDown={onListKey}>
            {colours.map((c) => {
              const ok = allowed(c.id);
              const on = c.id === current;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="radio"
                  data-id={c.id}
                  aria-checked={on}
                  tabIndex={on ? 0 : -1}
                  disabled={!ok}
                  title={ok ? c.name : `${c.name}: ${T.tooSimilar(otherName ?? '')}`}
                  className={`colour-swatch colour-swatch-${layer}`}
                  style={swatchStyle(c)}
                  onClick={() => choose(c.id)}
                >
                  <span className="visually-hidden">
                    {c.name}
                    {!ok && ` (${T.tooSimilar(otherName ?? '')})`}
                  </span>
                </button>
              );
            })}
          </span>
          <button type="button" className="link-button colour-reset" disabled={isDefault} onClick={() => onChange({ ...DEFAULT_LAYER_COLOURS })}>
            {T.reset}
          </button>
        </span>
      )}
    </span>
  );
}
