import { useCallback, useEffect, useRef, useState } from 'react';
import type { Check, DesignSpec, LypColours } from '../../engine/index.ts';
import { toScene, type Scene } from '../preview/scene.ts';
import { EngineClient, type EngineFile } from './engineClient.ts';
import type { BuildSummary, FileKind } from './protocol.ts';

/** Show the loading spinner only when the engine is busy longer than this. */
const SLOW_MS = 300;

export interface EngineState {
  /** Latest finished build: the spec it shows, its summary, checks and preview scene. */
  shown: { spec: DesignSpec; summary: BuildSummary; checks: Check[]; scene: Scene } | null;
  /** True while a build for newer settings is running or waiting. */
  busy: boolean;
  /** Busy for longer than SLOW_MS (show the spinner). */
  slow: boolean;
  error: string | null;
  /** Build a download file for these settings in the worker. */
  file: (spec: DesignSpec, which: FileKind, base: string, colours: LypColours) => Promise<EngineFile>;
}

/**
 * Runs the engine in a Web Worker for every valid spec. The page stays
 * responsive; `shown` always ends at the latest settings.
 */
export function useEngine(spec: DesignSpec, valid: boolean): EngineState {
  const client = useRef<EngineClient | null>(null);
  const [shown, setShown] = useState<EngineState['shown']>(null);
  const [busy, setBusy] = useState(false);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const c = new EngineClient(new Worker(new URL('./engine.worker.ts', import.meta.url), { type: 'module' }));
    let timer = 0;
    c.onBusy = (b) => {
      setBusy(b);
      clearTimeout(timer);
      if (b) timer = window.setTimeout(() => setSlow(true), SLOW_MS);
      else setSlow(false);
    };
    c.onBuilt = (r, s) => {
      performance.mark('scene-paths-start');
      const scene = toScene(r.scene);
      performance.measure('scene-paths', 'scene-paths-start');
      setShown({ spec: s, summary: r.summary, checks: r.checks, scene });
      setError(null);
    };
    c.onError = (m) => setError(m);
    client.current = c;
    return () => {
      clearTimeout(timer);
      c.dispose();
      client.current = null;
    };
  }, []);

  useEffect(() => {
    if (valid) client.current?.build(spec);
  }, [spec, valid]);

  const file = useCallback((s: DesignSpec, which: FileKind, base: string, colours: LypColours) => {
    if (!client.current) return Promise.reject(new Error('Engine not ready'));
    return client.current.file(s, which, base, colours);
  }, []);

  return { shown, busy, slow, error, file };
}
