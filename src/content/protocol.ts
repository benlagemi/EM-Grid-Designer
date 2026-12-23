// Fabrication protocol: the process used for our grids, as data.
// DRAFT content: Ben edits this file directly. The whole file is // REVIEW.
//
// Rules for this file:
// - Each step: a short general description (what and why, usable in any
//   cleanroom) plus "Our recipe" rows with our materials, tools and values.
// - A value that is not known yet is a `tbc` row ("to be confirmed"). Its
//   `tbc` name must also appear in docs/REVIEW-LIST.md (a test checks this).
// - No facility-specific UI instructions, recipe or folder names, or names
//   of people.
// - Exposure steps carry one recipe per route: photomask (validated, our MA6
//   values) and maskless (direct write, not yet established).
// - Do not add HF handling steps; the safety box refers to the institution's
//   HF procedures.

import { PROFILE } from '../config/profile.ts';
import type { Fabrication } from '../engine/index.ts';

/** A recipe row: a known value, or a value still to be confirmed. */
export type RecipeRow = { label: string; value: string } | { label: string; tbc: string };

export type Route = Fabrication;

export interface Exposure {
  photomask: { rows: RecipeRow[]; notes: string[] };
  maskless: { rows: RecipeRow[]; notes: string[] };
}

/** Recipe items in process order: rows, and (for exposure steps) the exposure block. */
export type RecipeItem = RecipeRow | { exposure: Exposure };

export interface ProtocolStep {
  id: string;
  title: string;
  /** Which GDSII layer this step serves, if any. */
  layer?: 1 | 2;
  /** What and why, without our specific values. */
  text: string;
  /** Details for the (i) popover. */
  info?: string[];
  /** A note shown at the top of the recipe box. */
  recipeNote?: string;
  recipe: RecipeItem[];
  /** Safety box shown under the step. */
  safety?: string;
}

const am = PROFILE.alignmentMarks.fine;
const vernierStep = +(am.pitchMask - am.pitchWafer).toFixed(3);
const vernierRange = +(vernierStep * am.vernN).toFixed(3);

const PHOTOMASK_NOTE =
  'Exposure times are for our MA6 mask aligner (lamp intensity not measured). Calibrate them on your own tool.';
const MASKLESS_NOTES = [
  'Parameters not yet established: the maskless route is pending its test exposure.',
  'Expose the same GDSII layer and establish the dose on your own tool.',
];

export const PROTOCOL = {
  title: 'Fabrication protocol',
  intro: 'Two-layer UV photolithography: a gold foil with holes (layer 1), then a plated gold mesh on top (layer 2).',
  layersTitle: 'How the two layers map onto the process',
  layersInfo: [
    'Layer 1 (film holes) is exposed in step 1. The resist stays where the holes will be; after metal deposition (step 2) and lift-off (step 3), the gold foil, the support film, carries the holes.',
    'Layer 2 (mesh) is exposed in step 4 into thick resist, aligned to the alignment marks written with layer 1. Gold is plated into the openings (step 5), so the mesh grows on the foil.',
    'Release (step 6) dissolves the titanium under the foil and frees the grids.',
    'In the Designer preview, layer 1 is dotted and layer 2 hatched.',
  ],
  noteShort: 'This is the process used for our grids. Verify every step with your own facility and staff before use.',
  noteFull:
    'This is the process used for our grids. Equipment, materials and safety rules differ between cleanrooms: verify every step with your own facility and staff before use.',
  recipeTitle: 'Our recipe',
  tbc: 'to be confirmed',
  // Generic route names; tool names (MA6) only in the recipe and its notes.
  routes: { photomask: 'Photomask (mask aligner)', maskless: 'Maskless (direct write)' } as Record<Route, string>,
  validated: 'validated',
  layerTag: (n: 1 | 2) => `Layer ${n}`,
  safetyTitle: 'Safety',
};

export const STEPS: ProtocolStep[] = [
  {
    id: 'substrate',
    title: 'Substrate',
    text: 'A flat, transparent wafer carries both layers. A vapour prime makes the surface water-repellent so the resist adheres.',
    recipe: [
      { label: 'Wafer', value: '4″ fused silica' },
      { label: 'Preparation', value: 'HMDS vapour prime only' },
    ],
  },
  {
    id: 'layer1-litho',
    title: 'Layer 1 lithography (image reversal)',
    layer: 1,
    text: 'An image-reversal resist is patterned so that it stays where the film holes will be, with an undercut edge that makes lift-off clean.',
    info: [
      'Image reversal: after the exposure through the layer-1 pattern, the reversal bake makes the exposed resist insoluble. The flood exposure then makes the rest soluble, so the developed pattern is the reverse of the exposure, with an undercut edge.',
    ],
    recipe: [
      { label: 'Resist', value: 'AZ5214E' },
      { label: 'Spin', value: '5000 rpm, 60 s' },
      { label: 'Soft bake', value: '110 °C, 1.5 min (contact hot plate)' },
      {
        exposure: {
          photomask: {
            rows: [
              { label: 'Mask', value: 'Layer 1 (film holes)' },
              { label: 'Contact', value: 'Low-vacuum contact' },
              { label: 'Exposure', value: '1.2–1.4 s' },
            ],
            notes: [PHOTOMASK_NOTE],
          },
          maskless: { rows: [], notes: MASKLESS_NOTES },
        },
      },
      { label: 'Reversal bake', value: '120 °C, 60 s' },
      { label: 'Flood exposure', value: '10 s, no mask' },
      { label: 'Develop', value: '60 s, gentle agitation' },
      { label: 'Developer', tbc: 'Layer 1 developer (for AZ5214E)' },
      { label: 'Rinse', value: 'DI water to 11–12 MΩ' },
      { label: 'Dry', value: 'Spin dry' },
    ],
  },
  {
    id: 'deposition',
    title: 'Metal deposition (e-beam evaporation)',
    layer: 1,
    text: 'A thin titanium layer and a gold film are evaporated over the resist pattern. The titanium is a sacrificial release layer, dissolved at the end to free the grids; the gold becomes the support foil and the seed for plating the mesh.',
    info: ['A short plasma de-scum first removes resist residue from the openings, so the metal sticks to the substrate there.'],
    recipe: [
      { label: 'De-scum', value: 'Plasma, before loading' },
      { label: 'De-scum settings', tbc: 'Plasma de-scum settings before evaporation' },
      { label: 'Loading', value: 'Wafers patterned side down' },
      { label: 'Pre-treatment', value: 'Pump to 9 × 10⁻⁷ Torr' },
      { label: 'Titanium', value: '30 nm (300 Å) at 5 Å/s' },
      { label: 'Gold', value: '50 nm' },
      { label: 'Gold rate', tbc: 'Gold evaporation rate' },
      { label: 'Post-treatment', value: 'Cool-down, 360 s' },
    ],
  },
  {
    id: 'lift-off',
    title: 'Lift-off',
    layer: 1,
    text: 'The resist is dissolved and takes the metal on top of it along, leaving the gold foil with the holes of layer 1.',
    recipe: [
      { label: 'Soak', value: 'Overnight in NMP' },
      { label: 'Clean', value: 'Acetone, methanol, isopropanol' },
      { label: 'Debris', value: 'Remove with an acetone gun' },
      { label: 'Dry', value: 'Nitrogen' },
    ],
  },
  {
    id: 'layer2-litho',
    title: 'Layer 2 lithography (thick positive resist)',
    layer: 2,
    text: 'A thick positive resist becomes the mould for the mesh: it is removed where gold will be plated. The layer-2 pattern is aligned to the alignment marks written with layer 1.',
    info: [
      `Each wafer has alignment windows left and right of the grid array. Find the coarse marks first, then use the box-in-box mark and the x/y verniers to align layer 2 to layer 1: the verniers read in ${vernierStep} µm steps over ±${vernierRange} µm.`,
      'The exposure is split into cycles with pauses so the thick resist does not overheat and the gas released during exposure can escape.',
    ],
    recipeNote: 'These values suit aged resist and are a baseline.',
    recipe: [
      { label: 'Prime', value: 'HMDS' },
      { label: 'Resist', value: 'AZ4562' },
      { label: 'Spin', value: '1250 rpm, 60 s' },
      { label: 'Resist thickness', tbc: 'AZ4562 resist thickness' },
      { label: 'Soft bake', value: '110 °C, 7 min' },
      {
        exposure: {
          photomask: {
            rows: [
              { label: 'Mask', value: 'Layer 2 (mesh)' },
              { label: 'Alignment', value: 'To the layer-1 alignment marks' },
              { label: 'Contact', value: 'Hard contact' },
              { label: 'Exposure', value: '8 cycles of 7 s, 80 s pause between cycles' },
            ],
            notes: [PHOTOMASK_NOTE],
          },
          maskless: { rows: [{ label: 'Alignment', value: 'To the layer-1 alignment marks' }], notes: MASKLESS_NOTES },
        },
      },
      { label: 'Rehydrate', value: 'Overnight (or per the resist datasheet)' },
      { label: 'Post-exposure bake', value: '90 °C, 2 min' },
      { label: 'Develop', value: '9 min, gentle agitation' },
      { label: 'Developer', tbc: 'Layer 2 developer (for AZ4562)' },
      { label: 'Rinse', value: 'DI water to 11–12 MΩ (thick resist may remain at the wafer edge)' },
      { label: 'Dry', value: 'Spin dry' },
      { label: 'De-scum', value: 'Plasma, before plating' },
      { label: 'De-scum settings', tbc: 'Plasma de-scum settings before plating' },
    ],
  },
  {
    id: 'plating',
    title: 'Gold electroplating',
    layer: 2,
    text: 'Gold is electroplated from the seed film into the openings of the resist mould, building up the mesh. The plating time sets the grid thickness.',
    info: [
      'The current scales with the plated area: for another design or wafer, keep the current density, not the current.',
      'Keeping the cell voltage below 1.23 V, the voltage at which water splits, avoids gas bubbles at the electrodes.',
      'Pre-warming the wafer avoids a sudden temperature change in the bath, which can delaminate the foil.',
    ],
    recipe: [
      { label: 'Solution', value: 'Gold plating solution' },
      { label: 'Solution name', tbc: 'Gold plating solution name' },
      { label: 'Bath', value: '54 °C, circulated' },
      { label: 'Anode', value: 'Platinum' },
      { label: 'Pre-warm', value: 'Wafer on the cathode holder, 54 °C for 15 min (oven or warm DI water)' },
      { label: 'Connection', value: 'Wafer = cathode (−), anode (+); no bubbles on the wafer' },
      { label: 'Stirring', value: 'Strong magnetic stirring' },
      { label: 'Current', value: '0.158 A constant, for our plated area' },
      { label: 'Current density', tbc: 'Plating current density' },
      { label: 'Cell voltage', value: 'Below 1.23 V' },
      { label: 'Rate', value: 'About 0.25 µm/min' },
      { label: 'Time', value: 'Desired thickness / rate, e.g. 5 µm ≈ 20 min' },
      { label: 'Thickness', value: 'Your choice, but below the AZ4562 resist thickness (step 4)' },
      { label: 'Finish', value: 'Lower the voltage slowly, rinse in 54 °C water, air dry overnight, covered' },
    ],
  },
  {
    id: 'release',
    title: 'Grid release',
    text: 'The resist mould is stripped, then the sacrificial titanium is dissolved so the grids come free from the wafer.',
    recipe: [
      { label: 'Resist strip', value: 'NMP, then a second stripper' },
      { label: 'Second stripper', tbc: 'Second resist stripper name' },
      { label: 'Rinse and dry', value: 'Rinse, spin dry' },
      { label: 'Release', value: 'Dissolve the titanium in 49 % HF overnight, wafer in a Teflon holder' },
      { label: 'Collect', value: 'Rinse in DI water and collect the free grids' },
    ],
    safety: 'HF is extremely hazardous, even in small amounts. Only trained users may handle it, following their institution’s HF safety procedures.',
  },
];

export const isExposure = (i: RecipeItem): i is { exposure: Exposure } => 'exposure' in i;
export const isTbc = (r: RecipeRow): r is { label: string; tbc: string } => 'tbc' in r;

/** Every "to be confirmed" item, including those inside the exposure blocks. */
export function tbcItems(steps: ProtocolStep[] = STEPS): string[] {
  const out: string[] = [];
  const rows = (rs: RecipeRow[]) => rs.forEach((r) => isTbc(r) && out.push(r.tbc));
  for (const s of steps)
    for (const i of s.recipe) {
      if (isExposure(i)) {
        rows(i.exposure.photomask.rows);
        rows(i.exposure.maskless.rows);
      } else rows([i]);
    }
  return out;
}
