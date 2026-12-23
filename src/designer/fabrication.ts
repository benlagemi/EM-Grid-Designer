// The fabrication route last chosen in the Designer (this visit only), and
// the ?route= query of the protocol link. The protocol page opens on the
// matching exposure tab: the query wins, then the Designer's choice, then
// photomask.
import type { Fabrication } from '../engine/index.ts';

let last: Fabrication | null = null;

export function setLastFabrication(f: Fabrication) {
  last = f;
}

export function lastFabrication(): Fabrication | null {
  return last;
}

/** Route from a hash such as "#/protocol?route=maskless" (null if absent or unknown). */
export function routeFromHash(hash: string): Fabrication | null {
  const q = hash.split('?')[1];
  const v = q ? new URLSearchParams(q).get('route') : null;
  return v === 'photomask' || v === 'maskless' ? v : null;
}

export function initialRoute(hash: string): Fabrication {
  return routeFromHash(hash) ?? last ?? 'photomask';
}
