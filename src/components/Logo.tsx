/**
 * Site logo (option A, same shapes as public/logo.svg). Inline so its two
 * theme colours follow the site's own theme variables (--logo-grid,
 * --logo-tip in styles.css) instead of a media query inside the SVG.
 */
export function Logo({ size = 28 }: { size?: number }) {
  return (
    <svg className="logo" viewBox="0 0 70 70" width={size} height={size} aria-hidden="true" focusable="false">
      <mask id="logo-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="70" height="70">
        <rect width="70" height="70" fill="#fff" />
        <line x1="67" y1="67" x2="42" y2="42" stroke="#000" strokeWidth="13" strokeLinecap="round" />
      </mask>
      <g stroke="var(--logo-grid)" fill="none" mask="url(#logo-cut)">
        <circle cx="30" cy="30" r="26" strokeWidth="6" />
        <g strokeWidth="3">
          <line x1="18" y1="10.38" x2="18" y2="49.62" />
          <line x1="26" y1="7.35" x2="26" y2="52.65" />
          <line x1="34" y1="7.35" x2="34" y2="52.65" />
          <line x1="42" y1="10.38" x2="42" y2="49.62" />
          <line x1="10.38" y1="18" x2="49.62" y2="18" />
          <line x1="7.35" y1="26" x2="52.65" y2="26" />
          <line x1="7.35" y1="34" x2="52.65" y2="34" />
          <line x1="10.38" y1="42" x2="49.62" y2="42" />
        </g>
      </g>
      <g transform="translate(62 62) rotate(-135)">
        <rect x="-6" y="-4.5" width="24" height="9" rx="1.5" fill="#e3a33a" />
        <polygon fill="var(--logo-tip)" points="18,-4.5 28,0 18,4.5" />
      </g>
    </svg>
  );
}
