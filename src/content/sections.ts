// (i) texts for the Designer sections (Grid, Film, Wafer, Mask plate options).
// DRAFT content: Ben edits this file directly. Numbers come from the process
// profile, so they never drift from the limits in use.
// Every statement marked // REVIEW has not been checked yet.
import type { ProcessProfile } from '../engine/index.ts';

const r = (x: { min: number; max: number }, unit = 'µm') => `${x.min}–${x.max} ${unit}`;

export function gridSectionInfo(p: ProcessProfile): string[] {
  const L = p.limits;
  return [
    `Grid diameter ${r(L.gridDiameter)}, rim width ${r(L.rimWidth)}. With several designs on one wafer, all designs share the grid diameter.`,
    // REVIEW
    'The institution name is written in the top of the rim (drawn on layer 1, cut out of layer 2). It reads mirrored from the back, so it shows which side of the grid is up. Leave it empty only if you do not need a side indicator.',
    'Each grid type lists its own allowed values in its (i).',
  ];
}

export function filmSectionInfo(p: ProcessProfile): string[] {
  return [
    // REVIEW
    `Holes extend ${p.holeFieldMargin} µm beyond the grid edge, so they still reach the rim if the two layers are slightly misaligned. This margin is a process setting, not a design parameter.`,
    // REVIEW: limit from the process profile (maxFoilSpan).
    `A foil spanning openings wider than ${p.maxFoilSpan} µm has not been tested in this process; the checks warn when it does (slot and hole grids start with a bare film for that reason).`,
    'Each film type lists its own allowed values in its (i).',
  ];
}

export function waferSectionInfo(p: ProcessProfile): string[] {
  const outline = p.waferSizes.filter((w) => w.usableOutline).map((w) => w.label);
  return [
    `Usable area: ${outline.length ? `on ${outline.join(', ')} the outline of the reference masks (a grid is placed when its centre lies inside it); on other sizes ` : ''}the wafer minus a ${p.edgeExclusion / 1000} mm edge exclusion.`,
    `Grid spacing ${r(p.limits.waferPitch)}, centre to centre, on a hexagonal layout.`,
    // REVIEW
    'With 2 or 3 designs the wafer is split into sectors, and each grid carries design ID dots in its rim: 1 dot for design A, 2 for B, 3 for C.',
  ];
}

export function maskPlateInfo(p: ProcessProfile): string[] {
  return [
    `Frame ring: a ${p.waferField.ring / 1000} mm ring on layer 1 around the wafer field.`,
    'Layer labels name the plate in its bottom-left corner. Layer 1 draws its label, layer 2 cuts its label out of the gold, and each plate shows only its own line. An empty label uses the wafer design name.',
  ];
}
