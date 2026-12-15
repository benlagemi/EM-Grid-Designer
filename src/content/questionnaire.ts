// "Help me choose": the questions. DRAFT content, Ben edits this file directly.
// Question and option ids are referenced by the rules in recommendations.ts.
//
// "Not sure" (option id UNSURE) never excludes a design: rules may give it
// points (the safest default of that branch), but no rule with negative
// points may list it (checked by recommend.test.ts).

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
  /**
   * Shown only when every listed question has one of the listed answers
   * (question id -> option ids). Answers to hidden questions are dropped.
   */
  showIf?: Record<string, string[]>;
}

/** Option id of every "Not sure" answer. */
export const UNSURE = 'unsure';
const notSure: QuestionOption = { id: UNSURE, label: 'Not sure' };

// REVIEW: wording and the answer options of every question.
export const QUESTIONS: Question[] = [
  {
    id: 'sample',
    text: 'What is your sample?',
    options: [
      { id: 'soluble', label: 'Purified soluble protein or complex' },
      { id: 'membrane', label: 'Membrane protein' },
      { id: 'filament', label: 'Filaments or fibrils' },
      { id: 'cells', label: 'Whole cells or bacteria' },
      { id: 'tissue', label: 'Tissue or resin sections' },
      notSure,
    ],
  },
  {
    id: 'cellsOnGrid',
    text: 'Do you grow cells on the grid?',
    showIf: { sample: ['cells'] },
    options: [
      { id: 'yes', label: 'Yes' },
      { id: 'no', label: 'No' },
    ],
  },
  {
    id: 'fib',
    text: 'Will you FIB-mill lamellae?',
    showIf: { cellsOnGrid: ['yes'] },
    options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }, notSure],
  },
  {
    id: 'cellControl',
    text: 'Do you want to control where cells settle or how they align?',
    showIf: { cellsOnGrid: ['yes'] },
    options: [
      { id: 'yes', label: 'Yes' },
      { id: 'no', label: 'No' },
    ],
  },
  {
    id: 'temperature',
    text: 'Will you image frozen-hydrated (cryo) or at room temperature?',
    options: [{ id: 'cryo', label: 'Cryo' }, { id: 'rt', label: 'Room temperature' }, notSure],
  },
  {
    id: 'method',
    text: 'What kind of data will you collect?',
    options: [
      { id: 'spa', label: 'Single-particle analysis' },
      { id: 'tomo', label: 'Tomography (tilt series)' },
      { id: 'screen', label: '2D imaging or screening' },
      notSure,
    ],
  },
  {
    id: 'clem',
    text: 'Do you need correlative light and electron microscopy (CLEM)?',
    help: 'Finding the same areas in the light microscope and in the EM.',
    options: [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }, notSure],
  },
];
