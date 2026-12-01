import { PROVISIONAL_NOTE } from '../content/catalog.ts';
import { PROFILE } from '../config/profile.ts';

/** Shown wherever values come from a placeholder process profile. */
export function ProvisionalBadge() {
  if (!PROFILE.provisional) return null;
  return (
    <span className="badge-provisional" title={PROVISIONAL_NOTE}>
      provisional
    </span>
  );
}
