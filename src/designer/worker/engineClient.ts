// Main-thread side of the engine worker.
//
// Builds: at most one in flight. A change that arrives meanwhile waits as the
// single pending build (a newer one replaces it), and the reply of the
// in-flight build is then discarded, so the preview only ever shows the
// latest settings. The worker is not terminated on a new change: it keeps the
// wafer-field cache, which makes the next build much faster.
// Files (downloads) queue behind the current build and reuse its result.
import type { DesignSpec, LypColours } from '../../engine/index.ts';
import type { BuiltReply, EngineReply, EngineRequest, FileKind } from './protocol.ts';

export interface WorkerLike {
  postMessage(message: EngineRequest): void;
  onmessage: ((e: MessageEvent<EngineReply>) => void) | null;
  terminate(): void;
}

export interface EngineFile {
  name: string;
  mime: string;
  data: Uint8Array;
}

export class EngineClient {
  /** Latest build result for the latest settings, with the spec it was built from. */
  onBuilt: (reply: BuiltReply, spec: DesignSpec) => void = () => {};
  /** True while a build is running or waiting. */
  onBusy: (busy: boolean) => void = () => {};
  onError: (message: string) => void = () => {};

  private nextId = 1;
  private inFlight: { id: number; spec: DesignSpec } | null = null;
  private pending: DesignSpec | null = null;
  private files = new Map<number, { resolve: (f: EngineFile) => void; reject: (e: Error) => void }>();
  private worker: WorkerLike;

  constructor(worker: WorkerLike) {
    this.worker = worker;
    worker.onmessage = (e) => this.receive(e.data);
  }

  build(spec: DesignSpec) {
    if (this.inFlight) {
      this.pending = spec;
      return;
    }
    this.send(spec);
    this.onBusy(true);
  }

  file(spec: DesignSpec, which: FileKind, base: string, colours: LypColours): Promise<EngineFile> {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.files.set(id, { resolve, reject });
      this.worker.postMessage({ type: 'file', id, spec, which, base, colours });
    });
  }

  dispose() {
    this.worker.terminate();
    for (const f of this.files.values()) f.reject(new Error('Engine stopped'));
    this.files.clear();
  }

  private send(spec: DesignSpec) {
    const id = this.nextId++;
    this.inFlight = { id, spec };
    this.worker.postMessage({ type: 'build', id, spec });
  }

  private receive(m: EngineReply) {
    const file = this.files.get(m.id);
    if (file) {
      this.files.delete(m.id);
      if (m.type === 'file') file.resolve({ name: m.name, mime: m.mime, data: m.data });
      else file.reject(new Error(m.type === 'error' ? m.message : 'Unexpected reply'));
      return;
    }
    if (!this.inFlight || m.id !== this.inFlight.id) return; // stale
    const { spec } = this.inFlight;
    this.inFlight = null;
    if (this.pending) {
      // Settings changed while this build ran: drop its result, build the latest.
      const next = this.pending;
      this.pending = null;
      this.send(next);
      return;
    }
    this.onBusy(false);
    if (m.type === 'built') this.onBuilt(m, spec);
    else if (m.type === 'error') this.onError(m.message);
  }
}
