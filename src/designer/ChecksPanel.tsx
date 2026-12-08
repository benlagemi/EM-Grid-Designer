import { useState } from 'react';
import type { Check, CheckStatus } from '../engine/index.ts';
import { summarize } from '../engine/index.ts';

const ORDER: CheckStatus[] = ['fail', 'warn', 'pass', 'info'];
const WORD: Record<CheckStatus, string> = { fail: 'Fail', warn: 'Warning', pass: 'Pass', info: 'Info' };
const ICON: Record<CheckStatus, string> = { fail: '✕', warn: '!', pass: '✓', info: 'i' };

/** Design checks, grouped; failures and warnings first, passes collapsed by default. */
export function ChecksPanel({ checks }: { checks: Check[] }) {
  const [showAll, setShowAll] = useState(false);
  const s = summarize(checks);
  const sorted = [...checks].sort((a, b) => ORDER.indexOf(a.status) - ORDER.indexOf(b.status));
  const visible = showAll ? sorted : sorted.filter((c) => c.status === 'fail' || c.status === 'warn');
  // groups in the engine order (process, designs, grid, wafer), whatever their status
  const groups = [...new Set(checks.map((c) => c.group))].filter((g) => visible.some((c) => c.group === g));

  return (
    <div className="panel checks" aria-labelledby="checks-title">
      <h2 id="checks-title">Design checks</h2>
      <p className={`checks-summary ${s.fail ? 'checks-bad' : 'checks-good'}`} role="status">
        {s.fail ? `${s.fail} failed` : 'No failures'} · {s.warn} {s.warn === 1 ? 'warning' : 'warnings'} · {s.pass} passed
      </p>
      {groups.map((g) => (
        <div key={g} className="check-group">
          <h3>{g}</h3>
          <ul className="check-list">
            {visible
              .filter((c) => c.group === g)
              .map((c) => (
                <li key={c.id} className={`check check-${c.status}`}>
                  <span className="check-icon" aria-hidden="true">
                    {ICON[c.status]}
                  </span>
                  <span className="check-text">
                    <span className="check-label">
                      <span className="visually-hidden">{WORD[c.status]}: </span>
                      {c.label}
                    </span>
                    <span className="check-detail">{c.detail}</span>
                  </span>
                </li>
              ))}
          </ul>
        </div>
      ))}
      <button type="button" className="link-button" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
        {showAll ? 'Show only problems' : `Show all ${checks.length} checks`}
      </button>
    </div>
  );
}
