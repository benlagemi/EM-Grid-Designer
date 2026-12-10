import type { CatalogEntry } from '../content/catalog.ts';
import { InfoPopover } from '../components/InfoPopover.tsx';

interface Props {
  label: string;
  entries: CatalogEntry[];
  selected: string;
  onSelect: (id: string) => void;
  /** Extra (i) lines per entry (allowed values from the process profile). */
  extraInfo?: (id: string) => string[];
  /** Short tag after the title of an entry (e.g. "R2/1"). */
  tags?: Record<string, string>;
}

/** Selectable cards (a radio group); unavailable entries are shown as "coming soon". */
export function Catalog({ label, entries, selected, onSelect, extraInfo, tags }: Props) {
  return (
    <div className="catalog" role="radiogroup" aria-label={label}>
      {entries.map((e) => {
        const active = e.id === selected;
        return (
          <div key={e.id} className={`card${active ? ' card-selected' : ''}${e.available ? '' : ' card-disabled'}`}>
            <button
              type="button"
              role="radio"
              aria-checked={active}
              disabled={!e.available}
              className="card-main"
              onClick={() => onSelect(e.id)}
            >
              <span className="card-title">
                {e.name}
                {tags?.[e.id] && <span className="card-tag">{tags[e.id]}</span>}
              </span>
              <span className="card-summary">{e.available ? e.summary : 'Coming soon'}</span>
            </button>
            <InfoPopover title={e.name} paragraphs={e.available && extraInfo ? [...e.info, ...extraInfo(e.id)] : e.info} />
          </div>
        );
      })}
    </div>
  );
}
