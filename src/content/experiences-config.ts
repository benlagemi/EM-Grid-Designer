// User experiences: submissions go through an external form, never the site.

/** Placeholder; while FORM_URL equals it, the share button shows "Form coming soon". */
export const FORM_URL_PLACEHOLDER = 'https://forms.example.org/em-grid-designer-experiences';

// REVIEW: replace with the link to the real form (Google Forms, Microsoft Forms, Tally, ...).
export const FORM_URL: string = FORM_URL_PLACEHOLDER;

/** True once the real form link is in. */
export function formReady(url: string = FORM_URL): boolean {
  return url !== FORM_URL_PLACEHOLDER;
}
