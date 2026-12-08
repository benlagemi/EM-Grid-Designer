// "Help me choose": the questions. DRAFT content, Ben edits this file directly.
// Question and option ids are referenced by the rules in recommendations.ts.

export interface QuestionOption {
  id: string;
  label: string;
}

export interface Question {
  id: string;
  text: string;
  /** One short line under the question. */
  help?: string;
  options: QuestionOption[];
}

// REVIEW: wording and the answer options of every question.
export const QUESTIONS: Question[] = [
  {
    id: 'sample',
    text: 'What is your sample?',
    options: [
      { id: 'soluble', label: 'Purified soluble protein or complex' },
      { id: 'membrane', label: 'Membrane protein (detergent, nanodisc, liposome)' },
      { id: 'filament', label: 'Filaments, fibrils or long assemblies' },
      { id: 'cells', label: 'Whole cells or bacteria' },
      { id: 'tissue', label: 'Tissue, sections or lamellae' },
    ],
  },
  {
    id: 'temperature',
    text: 'Will you image frozen-hydrated (cryo) or at room temperature?',
    options: [
      { id: 'cryo', label: 'Cryo' },
      { id: 'rt', label: 'Room temperature (negative stain, resin sections)' },
    ],
  },
  {
    id: 'cellsOnGrid',
    text: 'Do you grow cells directly on the grid?',
    help: 'For example cells cultured on the grid before plunge freezing.',
    options: [
      { id: 'yes', label: 'Yes' },
      { id: 'no', label: 'No' },
    ],
  },
  {
    id: 'method',
    text: 'What kind of data will you collect?',
    options: [
      { id: 'spa', label: 'Single-particle analysis' },
      { id: 'tomo', label: 'Tomography (tilt series)' },
      { id: 'screen', label: 'Screening or negative-stain imaging' },
    ],
  },
  {
    id: 'clem',
    text: 'Do you need correlative light and electron microscopy (CLEM)?',
    help: 'Finding the same areas in the light microscope and in the EM.',
    options: [
      { id: 'yes', label: 'Yes' },
      { id: 'no', label: 'No' },
    ],
  },
];
