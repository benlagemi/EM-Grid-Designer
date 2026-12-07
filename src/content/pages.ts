// Texts for the Home, Help me choose, Protocol and About pages.
// DRAFT content: Ben edits this file directly. Statements marked // REVIEW
// have not been checked yet. Placeholders are shown in [brackets].

export const HOME = {
  title: 'Design your own EM grids',
  // REVIEW
  intro:
    'Design a custom electron-microscopy grid in your browser and download a fabrication-ready GDS file for maskless photolithography. Everything runs locally: no account, no upload.',
  designer: {
    title: 'I know what I want',
    text: 'Go straight to the designer: pick a grid and a film, set the parameters, check the preview and download the GDS.',
    button: 'Open the designer',
  },
  help: {
    title: 'Help me choose',
    text: 'Answer a few questions about your experiment and get two or three suggested designs, with reasons.',
    button: 'Help me choose',
  },
};

export const HELP = {
  title: 'Help me choose',
  status: 'Coming soon. The questionnaire and its recommendation rules are being written and reviewed.',
  // REVIEW: the questions the questionnaire will ask.
  questions: [
    'What is your sample: purified protein, cells grown on the grid, tissue sections, or something else?',
    'Will you image at cryogenic temperature or at room temperature?',
    'Do you grow cells directly on the grid?',
    'Is it single-particle analysis or tomography (tilt series)?',
    'Do you need correlative light and electron microscopy (CLEM)?',
  ],
};

export const PROTOCOL = {
  title: 'Fabrication protocol',
  status: 'Placeholder. The steps below are an outline until the real process is added.',
  // REVIEW: outline only, to be replaced by the actual cleanroom protocol.
  steps: [
    { title: 'Layer 1: film holes', text: '[Resist, exposure of layer 1 on the maskless aligner, development, film patterning.]' },
    { title: 'Alignment', text: 'Find the alignment marks left and right of the grid array, then use the box-in-box and the verniers (0.5 µm per step, ±5 µm range) to align layer 2 to layer 1.' },
    { title: 'Layer 2: mesh', text: '[Resist, exposure of layer 2, development, gold plating of the mesh.]' },
    { title: 'Release', text: '[Strip, release of the grids from the wafer.]' },
  ],
};

export const ABOUT = {
  title: 'About and citation',
  // REVIEW
  text: 'EM Grid Designer accompanies a technical paper on lowering the barrier to custom EM grid fabrication. It grew out of master’s thesis work on fabricated EM grids.',
  paper: '[Paper title, authors, journal, year]',
  doi: '[DOI]',
  github: 'https://github.com/benlagemi/EM-Grid-Designer',
  citeAs: '[How to cite: full reference once the paper is published]',
};
