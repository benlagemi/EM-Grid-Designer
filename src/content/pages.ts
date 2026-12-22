// Texts for the Home, Help me choose, Protocol and About pages.
// DRAFT content: Ben edits this file directly. Statements marked // REVIEW
// have not been checked yet. Placeholders are shown in [brackets].

export const HOME = {
  title: 'Design your own EM grids',
  // REVIEW
  intro:
    'Design a custom electron-microscopy grid in your browser and download a fabrication-ready GDSII (.gds) file for maskless photolithography. Everything runs locally: no account, no upload.',
  designer: {
    title: 'I know what I want',
    text: 'Go straight to the designer: pick a grid and a film, set the parameters, check the preview and download the GDSII (.gds) file.',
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
  // REVIEW
  intro: 'Answer what you know; the suggestions update as you go.',
  status: 'Draft rules, not yet reviewed by an expert. Check the suggestions before you fabricate.',
  resultsTitle: 'Suggested designs',
  openButton: 'Open in designer',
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

// REVIEW: all texts of the "User experiences" page.
export const EXPERIENCES_PAGE = {
  title: 'User experiences',
  intro: 'How custom grids from this designer worked in other labs.',
  moderation: 'Submissions are reviewed before they appear here.',
  info: [
    'Share what you made: the grid and film, MLA or photomask, what worked, what did not, and your imaging results. Attach the design spec (.json) from the Designer so others can open your design.',
    'Images are welcome if you made them and choose a licence (for example CC BY 4.0); they are shown with your credit.',
    'The form is run outside this site; the site itself stores nothing. Every submission is read before it is published, and your name and institution appear only if you agree.',
  ],
  share: 'Share your experience',
  shareSoon: 'Form coming soon',
  emptyTitle: 'No experiences yet',
  emptyText: 'Made grids with this designer? Tell others how they worked, so the next lab can start from your results.',
  filters: { grid: 'Grid type', route: 'Fabrication', all: 'All' },
  routes: { mla: 'Maskless (MLA)', photomask: 'Photomask' },
  sections: { worked: 'What worked', didNotWork: 'What didn’t', imaging: 'Imaging' },
  open: 'Open this design',
  downloadSpec: 'Design spec (.json)',
  specError: 'The attached design could not be loaded.',
  noMatch: 'No experiences match these filters.',
};
