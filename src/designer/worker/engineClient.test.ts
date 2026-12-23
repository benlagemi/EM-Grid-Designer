import { describe, expect, it } from 'vitest';
import { DEFAULT_LYP_COLOURS } from '../../engine/export/lyp.ts';
import { defaultSpec } from '../../engine/index.ts';
import type { DesignSpec } from '../../engine/index.ts';
import { EngineClient, type WorkerLike } from './engineClient.ts';
import type { BuiltReply, EngineReply, EngineRequest } from './protocol.ts';

class FakeWorker implements WorkerLike {
  sent: EngineRequest[] = [];
  onmessage: ((e: MessageEvent<EngineReply>) => void) | null = null;
  terminated = false;
  postMessage(m: EngineRequest) {
    this.sent.push(m);
  }
  terminate() {
    this.terminated = true;
  }
  reply(m: EngineReply) {
    this.onmessage!({ data: m } as MessageEvent<EngineReply>);
  }
}

const spec = (name: string): DesignSpec => ({ ...defaultSpec(), name });
const built = (id: number) => ({ type: 'built', id }) as unknown as BuiltReply;

describe('engine client', () => {
  it('runs one build at a time and builds only the latest pending change', () => {
    const w = new FakeWorker();
    const c = new EngineClient(w);
    const shown: string[] = [];
    const busy: boolean[] = [];
    c.onBuilt = (_r, s) => shown.push(s.name);
    c.onBusy = (b) => busy.push(b);

    c.build(spec('a'));
    c.build(spec('b'));
    c.build(spec('c'));
    expect(w.sent.map((m) => m.spec.name)).toEqual(['a']);

    w.reply(built(w.sent[0].id)); // result of 'a' is stale: dropped, 'c' starts
    expect(shown).toEqual([]);
    expect(w.sent.map((m) => m.spec.name)).toEqual(['a', 'c']);

    w.reply(built(w.sent[1].id));
    expect(shown).toEqual(['c']);
    expect(busy).toEqual([true, false]);
  });

  it('ignores replies for unknown or old ids', () => {
    const w = new FakeWorker();
    const c = new EngineClient(w);
    const shown: string[] = [];
    c.onBuilt = (_r, s) => shown.push(s.name);
    c.build(spec('a'));
    w.reply(built(999));
    expect(shown).toEqual([]);
    w.reply(built(w.sent[0].id));
    w.reply(built(w.sent[0].id));
    expect(shown).toEqual(['a']);
  });

  it('resolves file requests by id, also while a build runs', async () => {
    const w = new FakeWorker();
    const c = new EngineClient(w);
    c.build(spec('a'));
    const p = c.file(spec('a'), 'gds', 'x', DEFAULT_LYP_COLOURS);
    const req = w.sent[1];
    expect(req.type).toBe('file');
    expect(req.type === 'file' && req.colours).toEqual(DEFAULT_LYP_COLOURS);
    w.reply({ type: 'file', id: req.id, name: 'x.gds', mime: 'application/octet-stream', data: new Uint8Array([1, 2]) });
    await expect(p).resolves.toMatchObject({ name: 'x.gds' });
    const q = c.file(spec('a'), 'zip', 'x', DEFAULT_LYP_COLOURS);
    w.reply({ type: 'error', id: w.sent[2].id, message: 'boom' });
    await expect(q).rejects.toThrow('boom');
  });

  it('reports a build error and becomes idle', () => {
    const w = new FakeWorker();
    const c = new EngineClient(w);
    const errors: string[] = [];
    const busy: boolean[] = [];
    c.onError = (m) => errors.push(m);
    c.onBusy = (b) => busy.push(b);
    c.build(spec('a'));
    w.reply({ type: 'error', id: w.sent[0].id, message: 'bad' });
    expect(errors).toEqual(['bad']);
    expect(busy).toEqual([true, false]);
  });
});
