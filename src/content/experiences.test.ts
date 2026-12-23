import { existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { defaultSpec } from '../engine/index.ts';
import { experienceIssues, experienceSpec } from '../designer/experiences.ts';
import { EXPERIENCES, type Experience } from './experiences.ts';
import { FORM_URL, FORM_URL_PLACEHOLDER, formReady } from './experiences-config.ts';

const inPublic = (p: string) => existsSync(new URL(`../../public/${p}`, import.meta.url));

describe('user experiences', () => {
  it('every entry is valid and every attached spec loads', () => {
    for (const e of EXPERIENCES) expect(experienceIssues(e, EXPERIENCES, inPublic), e.id).toEqual([]);
  });

  it('the form link is an https URL', () => {
    expect(new URL(FORM_URL).protocol).toBe('https:');
    expect(formReady(FORM_URL_PLACEHOLDER)).toBe(false);
    expect(formReady('https://forms.example.com/real')).toBe(true);
  });

  // The list starts empty, so the checks themselves are tested on samples
  // that never appear on the site.
  const sample = (over: Partial<Experience> = {}): Experience => ({
    id: 'sample-lab',
    title: 'Sample',
    date: '2027-01-15',
    gridType: 'square',
    filmType: 'round',
    route: 'maskless',
    worked: 'Flat foil.',
    didNotWork: 'Nothing.',
    imaging: 'Good ice.',
    images: [{ src: 'https://example.org/a.jpg', alt: 'A grid', credit: 'Someone', licence: 'CC BY 4.0' }],
    consent: true,
    spec: defaultSpec(),
    ...over,
  });

  it('accepts a complete sample entry with a spec', () => {
    const e = sample();
    expect(experienceIssues(e, [e], () => false)).toEqual([]);
    const s = experienceSpec(e);
    expect(s && 'spec' in s && s.spec.designs[0].grid.mesh.type).toBe('square');
  });

  it('rejects bad entries', () => {
    const bad = (over: Partial<Experience>) => {
      const e = sample(over);
      return experienceIssues(e, [e], () => false).join(' | ');
    };
    expect(bad({ id: 'Bad Id' })).toMatch(/^id:/);
    expect(bad({ date: '2027-02-30' })).toMatch(/date/);
    expect(bad({ worked: ' ' })).toMatch(/worked/);
    expect(bad({ name: '' })).toMatch(/name/);
    expect(bad({ gridType: 'folding' as never })).toMatch(/gridType/);
    expect(bad({ route: 'ebeam' as never })).toMatch(/route/);
    expect(bad({ consent: false as never })).toMatch(/consent/);
    expect(bad({ images: [{ src: 'http://x.org/a.jpg', alt: 'a', credit: 'b', licence: 'c' }] })).toMatch(/https/);
    expect(bad({ images: [{ src: 'experiences/missing.jpg', alt: 'a', credit: 'b', licence: '' }] })).toMatch(/licence.*no file|no file.*licence|licence/);
    expect(bad({ images: [{ src: 'experiences/missing.jpg', alt: 'a', credit: 'b', licence: 'c' }] })).toMatch(/no file/);
    expect(bad({ spec: { nonsense: true } })).toMatch(/spec: does not load/);
    const tooThin = defaultSpec();
    (tooThin.designs[0].grid.mesh as { bar: number }).bar = 0.01;
    expect(bad({ spec: tooThin })).toMatch(/spec: designs\.0/);
    expect(bad({ gridType: 'hex' })).toMatch(/no design with grid type "hex"/);
    const twin = sample();
    expect(experienceIssues(twin, [twin, sample()], () => false).join()).toMatch(/unique/);
  });
});
