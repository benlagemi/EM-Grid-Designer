// (i) texts for the Designer sections (Grid, Film, Wafer, Fabrication, Mask plate options / Frame and labels).
// DRAFT content: Ben edits this file directly. Numbers come from the process
// profile, so they never drift from the limits in use.
// Every statement marked // REVIEW has not been checked yet.
import type { Fabrication, ProcessProfile } from '../engine/index.ts';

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

/** Fabrication route names in the Designer: generic terms only, no tool names. */
export const FABRICATION_LABELS: Record<Fabrication, string> = {
  photomask: 'Photomask (mask aligner)',
  maskless: 'Maskless (direct write)',
};

// REVIEW
export function fabricationInfo(): string[] {
  return [
    'The GDSII file is the same for both routes: write it to two photomasks for a mask aligner, or expose it directly with a maskless (direct-write) tool.',
    'Photomask is the route our grids were made with. The maskless route is still waiting for its test exposure.',
    'The choice sets the frame defaults (frame ring and plate labels on for photomasks, off for direct write), the methods text and the tab the Fabrication protocol opens on.',
  ];
}

/** Title of the frame section: a mask plate only exists on the photomask route. */
export const FRAME_SECTION: Record<Fabrication, string> = {
  photomask: 'Mask plate options',
  maskless: 'Frame and labels',
};

export function maskPlateInfo(p: ProcessProfile, f: Fabrication = 'photomask'): string[] {
  return f === 'photomask'
    ? [
        `Frame ring: a ${p.waferField.ring / 1000} mm ring on layer 1 around the wafer field.`,
        'Layer labels name the plate in its bottom-left corner. Layer 1 draws its label, layer 2 cuts its label out of the gold, and each plate shows only its own line. An empty label uses the wafer design name.',
        'Both are on by default for photomasks.',
      ]
    : [
        `Frame ring: a ${p.waferField.ring / 1000} mm ring on layer 1 around the wafer field.`,
        'Layer labels name each layer in the bottom-left corner of the frame. Layer 1 draws its label, layer 2 cuts its label out of the gold. An empty label uses the wafer design name.',
        'Both are off by default for direct write; switch them on if you want them exposed.',
      ];
}
