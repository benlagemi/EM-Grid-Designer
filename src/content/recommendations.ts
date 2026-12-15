// "Help me choose": candidate designs and the rules that score them.
// DRAFT content, Ben edits this file directly. Every candidate, rule, reason
// and source note below is unreviewed (// REVIEW applies to the whole file).
//
// How scoring works (src/designer/recommend.ts): every candidate starts with
// its `base` points; each rule whose condition matches the answers adds its
// points (negative points push a candidate down) and, if it has one, shows
// its reason. The 2-3 highest-scoring candidates are shown, best first.
// A condition lists accepted option ids per question; all listed questions
// must match (unanswered questions never match).
import type { FilmSpec, Mesh } from '../engine/spec.ts';

export interface Rule {
  /** question id -> accepted option ids */
  when: Record<string, string[]>;
  points: number;
  /** Shown to the user when the rule applies (omit for a silent penalty). */
  reason?: string;
  /** Why the rule exists, for review: reasoning or a reference. Not shown. */
  source: string;
}

export interface Candidate {
  id: string;
  name: string;
  /** One line under the name. */
  summary: string;
  mesh: Mesh;
  film: FilmSpec;
  base: number;
  rules: Rule[];
}

// REVIEW: the whole list.
export const CANDIDATES: Candidate[] = [
  {
    id: 'spa-200-r1213',
    name: '200 mesh, R1.2/1.3 holey film',
    summary: 'Square 200 mesh with 1.2 µm holes, 1.3 µm apart.',
    mesh: { type: 'square', pitch: 125, bar: 40 },
    film: { type: 'round', diameter: 1.2, spacing: 1.3, lattice: 'triangular', clearCenter: 0 },
    base: 2,
    rules: [
      {
        when: { method: ['spa'], temperature: ['cryo'] },
        points: 4,
        reason: 'A common default for cryo single-particle work: many small holes give many exposures per window.',
        source: 'Common practice: Quantifoil/C-flat R1.2/1.3 on 200-300 mesh are among the most used SPA grids.',
      },
      {
        when: { sample: ['soluble'] },
        points: 2,
        reason: 'Small holes give thin, even ice for soluble particles.',
        source: 'Smaller holes tend to give thinner, more uniform ice; reasoning, not measured here.',
      },
      {
        when: { sample: ['cells', 'tissue'] },
        points: -4,
        source: 'Cells and sections need large open areas, not small-hole films.',
      },
    ],
  },
  {
    id: 'spa-200-r21',
    name: '200 mesh, R2/1 holey film',
    summary: 'Square 200 mesh with 2 µm holes, 1 µm apart.',
    mesh: { type: 'square', pitch: 125, bar: 40 },
    film: { type: 'round', diameter: 2, spacing: 1, lattice: 'triangular', clearCenter: 0 },
    base: 2,
    rules: [
      {
        when: { method: ['spa'], temperature: ['cryo'] },
        points: 3,
        reason: 'Larger holes leave room for several exposures per hole and suit larger particles.',
        source: 'Common practice: R2/1 is a standard SPA film; several shots per hole with beam-image shift.',
      },
      {
        when: { sample: ['membrane', 'filament'] },
        points: 2,
        reason: 'Larger holes help with membrane proteins and long filaments, which need wider ice.',
        source: 'Reasoning: large or elongated objects need more space than a 1.2 µm hole offers.',
      },
      {
        when: { sample: ['cells', 'tissue'] },
        points: -4,
        source: 'Cells and sections need large open areas, not small-hole films.',
      },
    ],
  },
  {
    id: 'tomo-bars',
    name: 'Parallel bars, R2/2 holey film',
    summary: 'R200 parallel bars (85 µm slots, 40 µm bars) and 2 µm holes, 2 µm apart.',
    mesh: { type: 'bars', bar: 40, slot: 85 },
    film: { type: 'round', diameter: 2, spacing: 2, lattice: 'triangular', clearCenter: 0 },
    base: 1,
    rules: [
      {
        when: { method: ['tomo'] },
        points: 5,
        reason: 'With the tilt axis along the bars, the bars do not block the beam at high tilt angles.',
        source: 'Geometry: a square mesh shadows the field at high tilt; slots along the tilt axis avoid that (parallel-bar grids are sold for tomography).',
      },
      {
        when: { method: ['spa', 'screen'] },
        points: -2,
        source: 'For SPA and screening the bar orientation brings no benefit.',
      },
    ],
  },
  {
    id: 'cells-100-r22',
    name: '100 mesh, R2/2 holey film',
    summary: 'Square 100 mesh (250 µm pitch) with 2 µm holes, 2 µm apart.',
    mesh: { type: 'square', pitch: 250, bar: 50 },
    film: { type: 'round', diameter: 2, spacing: 2, lattice: 'triangular', clearCenter: 0 },
    base: 1,
    rules: [
      {
        when: { cellsOnGrid: ['yes'] },
        points: 5,
        reason: 'Large windows give cells room to spread, and the holey film lets them attach and stay thin enough.',
        source: 'Common practice for cells grown on grids: gold, low mesh (e.g. 100-200), R2/2 SiO2 or carbon films.',
      },
      {
        when: { sample: ['cells', 'tissue'] },
        points: 3,
        reason: 'Big open windows help to find cells and lamellae, e.g. for FIB milling.',
        source: 'Reasoning: fewer bars means less of the sample lies on a bar.',
      },
      {
        when: { method: ['tomo'], sample: ['cells', 'tissue'] },
        points: 2,
        reason: 'Fewer bars also means fewer tilt angles where a bar blocks the view.',
        source: 'Geometry of tilted square meshes.',
      },
    ],
  },
  {
    id: 'clem-75-r22',
    name: '75 mesh, R2/2 holey film, for CLEM',
    summary: 'The largest catalog windows (333 µm pitch): easy to recognise in the light microscope.',
    mesh: { type: 'square', pitch: 333, bar: 50 },
    film: { type: 'round', diameter: 2, spacing: 2, lattice: 'triangular', clearCenter: 0 },
    base: 0,
    rules: [
      {
        when: { clem: ['yes'] },
        points: 6,
        reason:
          'Large windows are easy to match between light and electron microscope images; the institution name in the rim shows which side is up.',
        source: 'Reasoning: few, large windows are easy to count and match; a finder grid would be better but is not available in this catalog yet. 75 mesh trades film support for findability.',
      },
    ],
  },
  {
    id: 'negstain-400-continuous',
    name: '400 mesh, continuous foil',
    summary: 'Fine square mesh (63 µm pitch) with a closed foil.',
    mesh: { type: 'square', pitch: 63, bar: 33 },
    film: { type: 'continuous' },
    base: 0,
    rules: [
      {
        when: { temperature: ['rt'] },
        points: 4,
        reason: 'At room temperature a continuous support film holds the stain and the sample.',
        source: 'Common practice: negative stain on continuous carbon on 300-400 mesh.',
      },
      {
        when: { method: ['screen'] },
        points: 4,
        reason: 'A fine mesh supports the thin film well for quick screening.',
        source: 'Common practice for negative-stain screening.',
      },
      {
        when: { temperature: ['cryo'], method: ['spa', 'tomo'] },
        points: -3,
        source: 'A continuous foil adds background in cryo data collection.',
      },
    ],
  },
  {
    id: 'bare-200',
    name: '200 mesh, bare (no foil)',
    summary: 'Square 200 mesh with the foil removed in every window, for your own support film.',
    mesh: { type: 'square', pitch: 125, bar: 40 },
    film: { type: 'bare', openingOffset: 0 },
    base: 0,
    rules: [
      {
        when: { sample: ['membrane', 'soluble'], method: ['spa'] },
        points: 1,
        reason: 'A bare mesh lets you add your own support, such as graphene oxide or a lipid monolayer.',
        source: 'Reasoning: some SPA projects need a custom support film.',
      },
    ],
  },
  {
    id: 'hex-open',
    name: 'Hexagonal mesh, R2/1 holey film',
    summary: 'Honeycomb with 59 µm spacing and 9 µm bars: more open area.',
    mesh: { type: 'hex', pitch: 59, bar: 9 },
    film: { type: 'round', diameter: 2, spacing: 1, lattice: 'triangular', clearCenter: 0 },
    base: 1,
    rules: [
      {
        when: { method: ['spa'], temperature: ['cryo'] },
        points: 2,
        reason: 'Thin bars leave more open area, so more of the grid can be imaged.',
        source: 'Geometry: open area (window/pitch)^2 is about 72 % here vs about 46 % for 200 mesh.',
      },
      {
        when: { sample: ['cells', 'tissue'] },
        points: -3,
        source: 'Windows are too small for cells.',
      },
    ],
  },
];

/** At most this many recommendations are shown. */
export const MAX_RECOMMENDATIONS = 3;
