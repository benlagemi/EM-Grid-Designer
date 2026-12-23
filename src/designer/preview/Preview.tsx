import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import type { Scene } from './scene.ts';
import type { Layers, RenderInfo, View } from './render.ts';
import { render } from './render.ts';
import { LayerColourPicker } from './LayerColourPicker.tsx';
import type { LayerColourChoice } from '../layerColours.ts';

interface Props {
  scene: Scene;
  /** Centre-to-centre hole pitch, for the close-up preset (0 = no film). */
  holePitch: number;
  /** Extra toolbar items on the right (check status, download). */
  toolbarEnd?: ReactNode;
  /** The engine is computing newer settings. */
  busy?: boolean;
  /** ... for longer than about 300 ms: show the spinner. */
  slow?: boolean;
  /** Layer colour choice (preview, legend and the .lyp download). */
  colours: LayerColourChoice;
  onColours: (c: LayerColourChoice) => void;
}

const MAX_ZOOM = 400; // px per µm

export function Preview({ scene, holePitch, toolbarEnd, busy = false, slow = false, colours, onColours }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const viewRef = useRef<View | null>(null);
  // True while the view is the whole-wafer fit: it then refits when the preview is resized.
  const fitted = useRef(true);
  const sizeRef = useRef({ w: 0, h: 0 });
  const frame = useRef(0);
  const [layers, setLayers] = useState<Layers>({ mesh: true, holes: true });
  const [info, setInfo] = useState<RenderInfo | null>(null);

  const fitWafer = useCallback((): View => {
    const { w, h } = sizeRef.current;
    return { cx: 0, cy: 0, s: Math.min(w, h) / (2.08 * scene.waferR) };
  }, [scene]);

  const minZoom = () => fitWafer().s / 4;

  const draw = useCallback(() => {
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      const canvas = canvasRef.current;
      const view = viewRef.current;
      const { w, h } = sizeRef.current;
      if (!canvas || !view || w === 0) return;
      const next = render(canvas, scene, view, layers, w, h);
      // For timing (scripts measure edit -> preview drawn).
      performance.mark('preview-drawn');
      setInfo((prev) =>
        prev && prev.level === next.level && prev.note === next.note && prev.holesDrawn === next.holesDrawn ? prev : next,
      );
    });
  }, [scene, layers]);

  // Canvas size follows its container.
  useEffect(() => {
    const wrap = wrapRef.current!;
    const canvas = canvasRef.current!;
    const ro = new ResizeObserver(() => {
      const r = wrap.getBoundingClientRect();
      // Hidden (another page is shown): keep the old size and view.
      if (r.width === 0 || r.height === 0) return;
      const dpr = window.devicePixelRatio || 1;
      sizeRef.current = { w: r.width, h: r.height };
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      if (!viewRef.current || fitted.current) viewRef.current = fitWafer();
      draw();
    });
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [draw, fitWafer]);

  // Redraw on new design, layer change, or theme change.
  useEffect(() => {
    draw();
    // The colours come from CSS variables, which change with data-theme and
    // the layer colour choice (data-layer-colours).
    const mo = new MutationObserver(draw);
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme', 'data-layer-colours'] });
    return () => mo.disconnect();
  }, [draw]);

  // Wheel zoom around the cursor (non-passive so the page doesn't scroll).
  useEffect(() => {
    const canvas = canvasRef.current!;
    const onWheel = (e: WheelEvent) => {
      const v = viewRef.current;
      if (!v) return;
      e.preventDefault();
      const r = canvas.getBoundingClientRect();
      zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * 0.0015));
    };
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  });

  const zoomAt = (sx: number, sy: number, factor: number) => {
    const v = viewRef.current!;
    const { w, h } = sizeRef.current;
    const s = Math.min(MAX_ZOOM, Math.max(minZoom(), v.s * factor));
    // Keep the world point under the cursor fixed.
    const wx = v.cx + (sx - w / 2) / v.s;
    const wy = v.cy - (sy - h / 2) / v.s;
    viewRef.current = { s, cx: wx - (sx - w / 2) / s, cy: wy + (sy - h / 2) / s };
    fitted.current = false;
    draw();
  };

  // Drag to pan.
  const drag = useRef<{ x: number; y: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent) => {
    drag.current = { x: e.clientX, y: e.clientY };
    (e.target as Element).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    if (!drag.current || !viewRef.current) return;
    const v = viewRef.current;
    viewRef.current = { ...v, cx: v.cx - (e.clientX - drag.current.x) / v.s, cy: v.cy + (e.clientY - drag.current.y) / v.s };
    fitted.current = false;
    drag.current = { x: e.clientX, y: e.clientY };
    draw();
  };
  const onPointerUp = () => (drag.current = null);

  const nearestSite = () => {
    const v = viewRef.current ?? { cx: 0, cy: 0 };
    let best: readonly [number, number] = [0, 0];
    let d = Infinity;
    for (const p of scene.sites) {
      const dd = Math.hypot(p[0] - v.cx, p[1] - v.cy);
      if (dd < d) {
        d = dd;
        best = p;
      }
    }
    return best;
  };

  const setView = (v: View, fit = false) => {
    viewRef.current = v;
    fitted.current = fit;
    draw();
  };
  const { w, h } = sizeRef.current;
  const presets = {
    wafer: () => setView(fitWafer(), true),
    grid: () => {
      const [x, y] = nearestSite();
      setView({ cx: x, cy: y, s: Math.min(w, h) / (2.2 * scene.gridR) });
    },
    closeUp: () => {
      const [x, y] = nearestSite();
      // ~25 px between holes, or a few mesh windows without a film.
      const s = holePitch > 0 ? 25 / holePitch : Math.min(w, h) / (0.25 * scene.designs[0].meshR);
      setView({ cx: x, cy: y, s: Math.min(MAX_ZOOM, s) });
    },
  };

  const levelLabel = info ? { wafer: 'Wafer view', grid: 'Grid view', 'close-up': 'Close-up' }[info.level] : '';

  return (
    <div className="preview" data-busy={busy || undefined}>
      <div className="preview-toolbar" role="toolbar" aria-label="Preview controls">
        <div className="segmented">
          <button type="button" onClick={presets.wafer}>Wafer</button>
          <button type="button" onClick={presets.grid}>Grid</button>
          <button type="button" onClick={presets.closeUp}>Close-up</button>
        </div>
        <div className="segmented">
          <button type="button" aria-label="Zoom in" onClick={() => zoomAt(w / 2, h / 2, 1.6)}>+</button>
          <button type="button" aria-label="Zoom out" onClick={() => zoomAt(w / 2, h / 2, 1 / 1.6)}>−</button>
        </div>
        <span className="layer-toggle">
          <label className="toggle">
            <input type="checkbox" checked={layers.mesh} onChange={(e) => setLayers({ ...layers, mesh: e.target.checked })} />
            Layer 2 mesh
          </label>
          <LayerColourPicker layer="mesh" label="Layer 2 mesh" value={colours} onChange={onColours} />
        </span>
        <span className="layer-toggle">
          <label className="toggle">
            <input type="checkbox" checked={layers.holes} onChange={(e) => setLayers({ ...layers, holes: e.target.checked })} />
            Layer 1 holes
          </label>
          <LayerColourPicker layer="holes" label="Layer 1 holes" value={colours} onChange={onColours} />
        </span>
        {toolbarEnd && <div className="toolbar-end">{toolbarEnd}</div>}
      </div>
      <div className="preview-canvas" ref={wrapRef}>
        <canvas
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          aria-label="Design preview. Scroll to zoom, drag to pan."
          role="img"
        />
        {slow && (
          <div className="preview-busy" role="status">
            <svg className="busy-grid" viewBox="0 0 60 60" width="44" height="44" aria-hidden="true" focusable="false">
              <g stroke="var(--logo-grid)" fill="none">
                <circle cx="30" cy="30" r="26" strokeWidth="6" />
                <g strokeWidth="3">
                  <line x1="18" y1="10.38" x2="18" y2="49.62" />
                  <line x1="26" y1="7.35" x2="26" y2="52.65" />
                  <line x1="34" y1="7.35" x2="34" y2="52.65" />
                  <line x1="42" y1="10.38" x2="42" y2="49.62" />
                  <line x1="10.38" y1="18" x2="49.62" y2="18" />
                  <line x1="7.35" y1="26" x2="52.65" y2="26" />
                  <line x1="7.35" y1="34" x2="52.65" y2="34" />
                  <line x1="10.38" y1="42" x2="49.62" y2="42" />
                </g>
              </g>
            </svg>
            <span>Updating…</span>
          </div>
        )}
        <div className="preview-status" aria-live="polite">
          {levelLabel}
          {info?.level === 'close-up' && info.holesDrawn > 0 ? ` · ${info.holesDrawn.toLocaleString()} holes drawn` : ''}
          {info?.note ? ` · ${info.note}` : ''}
        </div>
      </div>
    </div>
  );
}
