// "Allowed: …" line for a grid or film type's (i), from its own controls and
// the process-profile ranges (standing rule: each type lists only its own).
import type { ControlId, FilmType, MeshType, ProcessProfile, Range } from '../engine/index.ts';
import { defaultFilm, defaultMesh, filmControls, meshControls } from '../engine/index.ts';

const MESH_TYPES: MeshType[] = ['square', 'hex', 'bars', 'radial', 'slot', 'hole'];
const FILM_TYPES: FilmType[] = ['round', 'square', 'elongated', 'bare', 'continuous'];

function controlRange(c: ControlId, type: string, p: ProcessProfile): [string, Range] | null {
  const L = p.limits;
  switch (c) {
    case 'mesh-size':
      return ['custom pitch', L.squarePitch];
    case 'equivalent-mesh':
      return ['custom centre spacing', L.hexPitch];
    case 'slot':
      return ['slot', L.slotWidth];
    case 'bar':
      return [type === 'radial' ? 'ring and spoke width' : 'bar', L.meshBar];
    case 'ring-spacing':
      return ['ring spacing', L.ringSpacing];
    case 'hub-radius':
      return ['hub radius', L.hubRadius];
    case 'opening-length':
      return ['length', L.gridOpening];
    case 'opening-width':
      return ['width', L.gridOpening];
    case 'opening-diameter':
      return ['diameter', L.gridOpening];
    case 'hole-diameter':
      return ['hole diameter', L.holeDiameter];
    case 'hole-side':
      return ['hole side', L.holeSide];
    case 'hole-spacing':
      return ['spacing', L.holeSpacing];
    case 'elongated-width':
      return ['hole width', L.filmSlotWidth];
    case 'elongated-length':
      return ['length', L.filmSlotLength];
    case 'elongated-pitch-x':
      return ['pitch x and y', L.filmSlotPitch];
    case 'opening-offset':
      return ['opening offset', L.openingOffset];
    default:
      return null; // presets and the lattice choice have no range
  }
}

export function allowedLine(kind: 'mesh' | 'film', id: string, p: ProcessProfile): string[] {
  const controls =
    kind === 'mesh'
      ? (MESH_TYPES as string[]).includes(id)
        ? meshControls(defaultMesh(id as MeshType))
        : []
      : (FILM_TYPES as string[]).includes(id)
        ? filmControls(defaultFilm(id as FilmType))
        : [];
  const parts = controls
    .map((c) => controlRange(c, id, p))
    .filter((x): x is [string, Range] => x !== null)
    .map(([name, r]) => (r.min < 0 ? `${name} −${-r.min} to ${r.max} µm` : `${name} ${r.min}–${r.max} µm`));
  const extra =
    kind === 'mesh' && (id === 'slot' || id === 'hole') ? ['the opening must fit inside the rim'] : [];
  if (!parts.length) return [];
  const text = [...parts, ...extra].join(', ');
  return [`Allowed: ${text[0].toUpperCase()}${text.slice(1)}.`];
}
