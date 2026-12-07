import type { ProcessProfile } from '../engine/profile.ts';
import profileJson from './process-profile.json';

/** The process profile the website uses. */
export const PROFILE = profileJson as unknown as ProcessProfile;
