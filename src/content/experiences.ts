// Approved user experiences, shown on the "User experiences" page.
// How to add one: see "How to add an experience" in CLAUDE.md.
// src/content/experiences.test.ts checks every entry (fields, consent,
// images, and that an attached design spec loads in the Designer).
import type { FilmType, MeshType } from '../engine/index.ts';

export type FabricationRoute = 'photomask' | 'maskless';

export interface ExperienceImage {
  /** A file in public/experiences/ (e.g. "experiences/lab-x-tomo.jpg") or an https link. */
  src: string;
  /** What the image shows (for screen readers). */
  alt: string;
  /** Who made the image, e.g. "J. Doe, Lab X". */
  credit: string;
  /** Licence the author gave, e.g. "CC BY 4.0". */
  licence: string;
}

export interface Experience {
  /** Unique, lowercase with dashes; also the name of the spec file. */
  id: string;
  title: string;
  /** Date of the submission or of the experiment, YYYY-MM-DD. */
  date: string;
  /** Optional: only if the submitter agreed to be named. */
  name?: string;
  institution?: string;
  gridType: MeshType;
  filmType: FilmType;
  route: FabricationRoute;
  worked: string;
  didNotWork: string;
  imaging: string;
  images: ExperienceImage[];
  /** The submitter agreed to publication (form consent box). Must be true. */
  consent: true;
  /** Optional design spec (the .json from the Designer), imported from ./experiences/<id>.json. */
  spec?: unknown;
}

// Newest first. Example of an entry with a spec:
//
//   import labXSpec from './experiences/lab-x-r12.json';
//   {
//     id: 'lab-x-r12',
//     title: 'Thin parallel bars for lamellae',
//     date: '2027-03-01',
//     institution: 'Lab X, Some University',
//     gridType: 'bars',
//     filmType: 'continuous',
//     route: 'maskless',
//     worked: '...',
//     didNotWork: '...',
//     imaging: '...',
//     images: [{ src: 'experiences/lab-x-r12.jpg', alt: '...', credit: 'J. Doe, Lab X', licence: 'CC BY 4.0' }],
//     consent: true,
//     spec: labXSpec,
//   },
export const EXPERIENCES: Experience[] = [];
