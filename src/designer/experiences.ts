// Logic for the "User experiences" page: open an attached design spec and
// check entries (used by the page and by src/content/experiences.test.ts).
import type { DesignSpec } from '../engine/index.ts';
import { loadSpec, validateSpec } from '../engine/index.ts';
import { PROFILE } from '../config/profile.ts';
import { FILM_TYPES, GRID_TYPES } from '../content/catalog.ts';
import type { Experience } from '../content/experiences.ts';

/** Load an entry's spec the same way as "Load design": loadSpec, then the Designer's validation. */
export function experienceSpec(e: Experience): { spec: DesignSpec; issues: string[] } | { error: string } | null {
  if (e.spec === undefined) return null;
  try {
    const spec = loadSpec(structuredClone(e.spec));
    return { spec, issues: validateSpec(spec, PROFILE).map((i) => `${i.path} ${i.message}`) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

export const gridTypeName = (id: string) => GRID_TYPES.find((t) => t.id === id)?.name ?? id;
export const filmTypeName = (id: string) => FILM_TYPES.find((t) => t.id === id)?.name ?? id;

/** URL of an image: local files live in public/experiences/. */
export function imageUrl(src: string, base = import.meta.env?.BASE_URL ?? '/'): string {
  return /^https:\/\//.test(src) ? src : base + src;
}

/**
 * Problems with one entry (empty = valid). fileExists checks a path below
 * public/ (tests pass the real file system).
 */
export function experienceIssues(e: Experience, all: readonly Experience[], fileExists: (publicPath: string) => boolean): string[] {
  const out: string[] = [];
  const need = (ok: boolean, msg: string) => ok || out.push(msg);
  need(/^[a-z0-9]+(-[a-z0-9]+)*$/.test(e.id), 'id: lowercase letters, digits and dashes');
  need(all.filter((x) => x.id === e.id).length === 1, 'id: must be unique');
  const d = /^(\d{4})-(\d{2})-(\d{2})$/.exec(e.date);
  need(!!d && !Number.isNaN(Date.parse(e.date)) && new Date(e.date).toISOString().slice(0, 10) === e.date, 'date: YYYY-MM-DD');
  for (const k of ['title', 'worked', 'didNotWork', 'imaging'] as const) need(typeof e[k] === 'string' && e[k].trim().length > 0, `${k}: must not be empty`);
  for (const k of ['name', 'institution'] as const) need(e[k] === undefined || e[k]!.trim().length > 0, `${k}: leave it out instead of empty`);
  need(GRID_TYPES.some((t) => t.id === e.gridType), `gridType: unknown "${e.gridType}"`);
  need(FILM_TYPES.some((t) => t.id === e.filmType), `filmType: unknown "${e.filmType}"`);
  need(e.route === 'photomask' || e.route === 'maskless', 'route: "photomask" or "maskless"');
  need(e.consent === true, 'consent: must be true (publication agreed in the form)');
  e.images.forEach((im, k) => {
    for (const f of ['alt', 'credit', 'licence'] as const) need(typeof im[f] === 'string' && im[f].trim().length > 0, `images[${k}].${f}: must not be empty`);
    if (/^https?:\/\//.test(im.src)) need(im.src.startsWith('https://'), `images[${k}].src: links must use https`);
    else need(im.src.startsWith('experiences/') && fileExists(im.src), `images[${k}].src: no file public/${im.src}`);
  });
  const s = experienceSpec(e);
  if (s && 'error' in s) out.push(`spec: does not load (${s.error})`);
  else if (s) {
    for (const i of s.issues) out.push(`spec: ${i}`);
    need(s.spec.designs.some((d) => d.grid.mesh.type === e.gridType), `spec: no design with grid type "${e.gridType}"`);
  }
  return out;
}
