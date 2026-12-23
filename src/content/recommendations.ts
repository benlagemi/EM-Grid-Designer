// "Help me choose": candidate designs and the rules that score them.
// DRAFT content, Ben edits this file directly. Every candidate, rule, reason
// and source note below is unreviewed (// REVIEW applies to the whole file).
//
// How scoring works (src/designer/recommend.ts): every candidate starts with
// its `base` points; each rule whose condition matches the answers adds its
// points (negative points push a candidate down) and, if it has one, shows
// its reason. The 2-3 highest-scoring candidates are shown, best first.
// A condition lists accepted option ids per question; all listed questions
// must match (unanswered and hidden questions never match).
//
// "Not sure" (UNSURE) falls back to the safest default of its branch: cryo
// for the temperature, 200 mesh R2/1 for the sample, the data and FIB
// milling, and "no" for CLEM. It may add points, never take them away.
import type { FilmSpec, Mesh } from '../engine/spec.ts';
import { UNSURE } from './questionnaire.ts';

/** Cryo, or not sure (cryo is the safe default). */
const CRYO = ['cryo', UNSURE];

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
        when: { method: ['spa'], temperature: CRYO },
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
        when: { method: ['spa'], temperature: CRYO },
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
        when: { sample: [UNSURE] },
        points: 2,
        reason: 'A general-purpose choice while the sample is not settled.',
        source: 'Safest default for an unknown sample: the most widely used grid type.',
      },
      {
        when: { method: [UNSURE] },
        points: 2,
        reason: 'R2/1 on 200 mesh suits single-particle work and tomography alike, so it is a safe start.',
        source: 'Safest default for an unknown data type.',
      },
      {
        when: { fib: ['yes'] },
        points: 10,
        reason: 'For FIB milling, 200 mesh gives many windows to mill lamellae in, and the bars keep the film stable.',
        source: 'Common practice: cells for FIB milling are often grown on gold 200 mesh R2/1 grids.',
      },
      {
        when: { fib: [UNSURE] },
        points: 3,
        reason: 'If you may FIB-mill later, 200 mesh R2/1 keeps that option open.',
        source: 'Safest default when FIB milling is undecided.',
      },
      {
        when: { sample: ['tissue'] },
        points: -4,
        source: 'Sections need large open areas, not small-hole films.',
      },
      {
        when: { fib: ['no'] },
        points: -3,
        source: 'Cells grown on the grid without milling need larger windows (see 100 mesh).',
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
        when: { sample: ['cells', 'tissue'], temperature: CRYO },
        points: 3,
        reason: 'Big open windows help to find cells and lamellae.',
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
    id: 'cells-elongated-hex',
    name: 'Hexagonal mesh, elongated holes with clear window centres',
    summary: '2 × 6 µm elongated holes at 5 × 9 µm, none in the middle 35 µm of each 60 µm hexagon.',
    mesh: { type: 'hex', pitch: 60, bar: 9 },
    film: { type: 'elongated', width: 2, length: 6, pitchX: 5, pitchY: 9, lattice: 'offset', clearCenter: 35 },
    base: 0,
    rules: [
      {
        when: { cellControl: ['yes'] },
        points: 14,
        reason: 'The elongated holes guide how cells align, and the hole-free window centres give them a flat spot to settle on.',
        source: 'Contact guidance: cells align along micro-grooves and elongated features; our contact-guidance reference mask was made to test this on grids. Unverified for this foil.',
      },
    ],
  },
  {
    id: 'cells-elongated-200',
    name: '200 mesh, 2 × 8 µm elongated holes',
    summary: '2 × 8 µm elongated holes at 5 × 11 µm on a 200 mesh.',
    mesh: { type: 'square', pitch: 125, bar: 35 },
    film: { type: 'elongated', width: 2, length: 8, pitchX: 5, pitchY: 11, lattice: 'offset', clearCenter: 0 },
    base: 0,
    rules: [
      {
        when: { cellControl: ['yes'] },
        points: 12,
        reason: 'Longer elongated holes across larger windows: an alignment cue for cells that need more room.',
        source: 'The square-mesh variant on our contact-guidance reference mask. Unverified.',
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
    id: 'sections-slot',
    name: 'Slot grid L2X1, bare',
    summary: 'One 2000 × 1000 µm slot, no foil: add your own Formvar film for the section ribbon.',
    mesh: { type: 'slot', length: 2000, width: 1000 },
    film: { type: 'bare', openingOffset: 0 },
    base: 0,
    rules: [
      {
        when: { sample: ['tissue'], temperature: ['rt'] },
        points: 8,
        reason: 'A ribbon of serial sections lies along the slot without bars hiding any of it.',
        source: 'Common practice: serial resin sections are collected on Formvar-coated 2 × 1 mm slot grids.',
      },
    ],
  },
  {
    id: 'sections-hole',
    name: 'Hole grid 1000 µm, bare',
    summary: 'One 1000 µm round opening, no foil: add your own Formvar film.',
    mesh: { type: 'hole', diameter: 1000 },
    film: { type: 'bare', openingOffset: 0 },
    base: 0,
    rules: [
      {
        when: { sample: ['tissue'], temperature: ['rt'] },
        points: 7,
        reason: 'A single round opening shows a whole section without bars.',
        source: 'Common practice: single-hole grids with a Formvar film for single sections.',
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
      {
        when: { sample: ['tissue'] },
        points: -3,
        source: 'Sections need large openings, not a fine mesh.',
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
        when: { method: ['spa'], temperature: CRYO },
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
