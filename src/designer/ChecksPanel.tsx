import { useState } from 'react';
import type { Check, CheckStatus } from '../engine/index.ts';
import { summarize } from '../engine/index.ts';
import { InfoPopover } from '../components/InfoPopover.tsx';
import { CHECK_INFO } from '../content/check-info.ts';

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
    <div className="panel checks" id="checks" aria-labelledby="checks-title">
      <h2 id="checks-title" tabIndex={-1}>
        Design checks
      </h2>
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
                      {CHECK_INFO[c.id] && <InfoPopover title={c.label} paragraphs={CHECK_INFO[c.id]} />}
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

/**
 * Compact check status for the preview toolbar ("✓ 15 passed · 1 warning",
 * red with a cross when something fails). Click: scroll to the checks panel.
 */
export function CheckStatus({ checks }: { checks: Check[] }) {
  const s = summarize(checks);
  const tone = s.fail ? 'fail' : s.warn ? 'warn' : 'pass';
  const parts = [
    s.fail ? `${s.fail} failed` : `${s.pass} passed`,
    s.warn ? `${s.warn} ${s.warn === 1 ? 'warning' : 'warnings'}` : '',
  ].filter(Boolean);
  const go = () => {
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    document.getElementById('checks')?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' });
    document.getElementById('checks-title')?.focus({ preventScroll: true });
  };
  return (
    <button type="button" className={`check-status check-status-${tone}`} onClick={go} title="Go to the design checks">
      <span aria-hidden="true">{s.fail ? '✕' : '✓'}</span> {parts.join(' · ')}
      <span className="visually-hidden"> (go to the design checks)</span>
    </button>
  );
}
