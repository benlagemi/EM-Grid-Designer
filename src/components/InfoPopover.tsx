import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';

interface Props {
  title: string;
  paragraphs: string[];
}

const WIDTH = 300;
const MARGIN = 8;
/** Open upwards if less than this much room is left below the button (px). */
const FLIP_BELOW = 260;

/**
 * Small (i) button that opens an explanation. The popover is placed under the
 * button (above it near the bottom of the window) and kept inside the viewport; it closes on Escape, outside click,
 * scroll or resize.
 */
export function InfoPopover({ title, paragraphs }: Props) {
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ left: number; width: number; top?: number; bottom?: number } | null>(null);
  const id = useId();
  const ref = useRef<HTMLSpanElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    if (!open || !buttonRef.current) return;
    const r = buttonRef.current.getBoundingClientRect();
    const width = Math.min(WIDTH, window.innerWidth - 2 * MARGIN);
    const left = Math.min(Math.max(MARGIN, r.right - width), window.innerWidth - width - MARGIN);
    // Open upwards when there is little room below (e.g. the last item on the page).
    const below = window.innerHeight - r.bottom;
    const up = below < FLIP_BELOW && r.top > below;
    setPos(up ? { left, bottom: window.innerHeight - r.top + 6, width } : { left, top: r.bottom + 6, width });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = () => setOpen(false);
    const onKey = (e: KeyboardEvent) => {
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

  return (
    <span className="info" ref={ref}>
      <button
        ref={buttonRef}
        type="button"
        className="info-button"
        aria-label={`About ${title}`}
        aria-expanded={open}
        aria-controls={id}
        onClick={(e) => {
          e.stopPropagation();
          setOpen(!open);
        }}
      >
        i
      </button>
      {open && pos && (
        <span className="info-popover" id={id} role="dialog" aria-label={title} style={pos}>
          <strong>{title}</strong>
          {paragraphs.map((p, k) => (
            <span className="info-paragraph" key={k}>
              {p}
            </span>
          ))}
        </span>
      )}
    </span>
  );
}
