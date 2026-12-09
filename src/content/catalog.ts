// Catalog texts for the Designer's grid and film cards and their (i) popovers.
// DRAFT content: Ben edits this file directly, no component changes needed.
// Every statement marked // REVIEW has not been checked yet.

export interface CatalogEntry {
  id: string;
  name: string;
  /** False = shown greyed out as "coming soon". */
  available: boolean;
  /** One line on the card. */
  summary: string;
  /** Paragraphs in the (i) popover. */
  info: string[];
}

export const GRID_TYPES: CatalogEntry[] = [
  {
    id: 'square',
    name: 'Square mesh',
    available: true,
    summary: 'Classic square windows, 75–400 mesh.',
    info: [
      // REVIEW
      'The standard support for single-particle cryo-EM. Square windows give straightforward navigation and atlas imaging.',
      // REVIEW
      'Catalog mesh numbers follow mesh = 25000 / pitch (µm): 200 mesh = 125 µm pitch. Finer mesh (more bars) supports the film better but leaves less open area.',
      'Pick a catalog mesh size or a custom pitch, and the bar width; the window is pitch − bar.',
    ],
  },
  {
    id: 'hex',
    name: 'Hexagonal mesh',
    available: true,
    summary: 'Honeycomb windows, more open area.',
    info: [
      // REVIEW
      'A honeycomb distributes stress evenly and gives a higher open-area fraction than a square mesh with the same bar width.',
      'Pick an equivalent mesh size (25000 / centre spacing) or a custom centre spacing, and the bar width; the hexagon is spacing − bar across flats.',
    ],
  },
  {
    id: 'radial',
    name: 'Radial',
    available: true,
    summary: 'Spokes and rings from a solid hub.',
    info: [
      // REVIEW
      'Straight spokes from a solid hub, crossed by concentric rings. All bars have the same width. The windows are ring sectors, so their size grows little from the centre to the rim, and the hub marks the grid centre.',
      // REVIEW: our definition; catalog radial grids differ in detail.
      'Rings are centred at hub radius + k × ring spacing. The grid starts with 8 spokes; at a ring where the next windows would be wider than 2 × ring spacing, the spokes double, and the new spokes start on that ring midway between the old ones.',
      'No ring is closer than half a ring spacing to the rim, so the outer windows end at the rim and never become thin slivers.',
    ],
  },
  {
    id: 'bars',
    name: 'Parallel bars',
    available: true,
    summary: 'Long slots between parallel bars.',
    info: [
      // REVIEW
      'Straight bars in one direction with long open slots between them. Useful for tomography tilt series: with the tilt axis along the bars, the bars do not block the beam at high tilt.',
      'Pick a catalog grid (R100: 200 µm slots, 50 µm bars; R200: 85 µm slots, 40 µm bars; R300: 45 µm slots, 38 µm bars) or Custom, and adjust the slot and bar widths (slot 43–200 µm); the bar pitch is bar + slot. The bars run vertically, from the institution name at the top of the rim to the bottom.',
      'Slots that would be cut by the rim are left solid, like the edge windows of a mesh.',
    ],
  },
  // REVIEW: what "Type D" means is not settled, so it stays "coming soon".
  //   * In the Veco codes the "D" suffix marks "oyster" (folding) grids: two
  //     grids hinged together that close over the sample (see Folding grid).
  //   * One retailer lists R300D as "Parallel Bar with Divider", with the
  //     same dimensions as R300, so "D" may also mean a divider bar across
  //     the slots.
  // Confirm which reading is meant (and the dimensions) before building it.
  {
    id: 'type-d',
    name: 'Type D',
    available: false,
    summary: 'Catalog Type D grid.',
    info: ['Coming soon.'],
  },
  {
    id: 'hole',
    name: 'Hole grid',
    available: false,
    summary: 'Round openings in a solid disc.',
    info: ['Coming soon.'],
  },
  {
    id: 'slot',
    name: 'Slot grid',
    available: false,
    summary: 'One long slot.',
    info: ['Coming soon.'],
  },
  {
    id: 'folding',
    name: 'Folding grid',
    available: false,
    summary: 'Two halves that fold over the sample.',
    info: ['Coming soon.'],
  },
];
// Catalog rule (CLAUDE.md): only grid types from the standard commercial
// catalog. Do not add invented types.

export const FILM_TYPES: CatalogEntry[] = [
  {
    id: 'round',
    name: 'Round holes',
    available: true,
    summary: 'Regular holes, e.g. R2/1.',
    info: [
      // REVIEW
      'A perforated support film with regular round holes. "R2/1" means 2 µm holes with 1 µm between hole edges (3 µm pitch).',
      // REVIEW: check the commercial lattice before calling triangular the standard.
      'Triangular lattice (default, as in our reference masks) or square lattice.',
      'The holes extend a little beyond the gold disc (set by the process), so they still reach the rim if the two layers are slightly misaligned.',
    ],
  },
  {
    id: 'bare',
    name: 'Bare mesh (no foil)',
    available: true,
    summary: 'Foil removed in every window.',
    info: [
      // REVIEW
      'Layer 1 opens every mesh window (every slot of a bar grid), so the foil is removed there and only the gold mesh remains, e.g. to add your own support film later.',
      // REVIEW
      'Under the bars and the rim layer 1 stays closed: the Ti/Au there is the plating seed for the mesh.',
      // REVIEW: default 0; a small positive value removes foil right up to the bar edges despite misalignment.
      'The window opening offset grows (positive) or shrinks (negative) each opening relative to its window, to allow for misalignment between the two layers. Openings never reach under the rim.',
    ],
  },
  {
    id: 'continuous',
    name: 'Continuous foil (no holes)',
    available: true,
    summary: 'Closed foil over the whole grid.',
    info: [
      // REVIEW
      'Layer 1 stays empty inside the grid, so a continuous foil covers every window, e.g. for negative stain or as a base for your own film.',
      'The wafer field, bridges and alignment marks are the same as for the other films.',
    ],
  },
  {
    id: 'square',
    name: 'Square holes',
    available: true,
    summary: 'Regular square holes.',
    info: [
      // REVIEW
      'A perforated support film with square holes, set like round holes: the side of each hole and the edge-to-edge spacing along a row; the pitch is side + spacing.',
      // REVIEW: default 2 µm squares at 4 µm pitch, square lattice.
      'Square lattice (default: rows and columns of holes, so every hole has the same foil width on all four sides) or triangular (rows offset by half a pitch, as for round holes).',
      'On the triangular lattice square holes in neighbouring rows come closer than the spacing; the checks test that smallest gap.',
      'The holes extend a little beyond the gold disc (set by the process), so they still reach the rim if the two layers are slightly misaligned.',
    ],
  },
  {
    id: 'slots',
    name: 'Slots',
    available: false,
    summary: 'Elongated holes.',
    info: ['Coming soon.'],
  },
  {
    id: 'holey',
    name: 'Random holey',
    available: false,
    summary: 'Seeded random holes, like lacey carbon.',
    info: ['Coming soon.'],
  },
];

/** Text shown with every "provisional" badge. */
export const PROVISIONAL_NOTE =
  'The fabrication limits are placeholders until the real MLA process limits are entered. Do not fabricate from this design yet.';
