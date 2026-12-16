import { useEffect, useState } from 'react';
import { applyTheme, currentTheme, darkQuery, saveTheme, savedTheme, systemTheme, type Theme } from '../theme.ts';

/** Sun / moon button in the header, drawn in the logo's stroke style. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<Theme>(currentTheme);

  // Until the user picks a theme, follow changes of the system setting.
  useEffect(() => {
    const mq = darkQuery();
    const onChange = () => {
      if (savedTheme()) return;
      const t = systemTheme();
      applyTheme(t);
      setTheme(t);
    };
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  const next: Theme = theme === 'dark' ? 'light' : 'dark';
  const toggle = () => {
    applyTheme(next);
    saveTheme(next);
    setTheme(next);
  };

  return (
    <button type="button" className="theme-toggle" onClick={toggle} aria-label={`Switch to ${next} theme`} title={`Switch to ${next} theme`}>
      <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false" fill="none" stroke="var(--logo-grid)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {theme === 'dark' ? (
          // Sun: shown in dark mode, switches to light.
          <>
            <circle cx="12" cy="12" r="4.5" />
            <path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8" />
          </>
        ) : (
          // Moon: shown in light mode, switches to dark.
          <path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" />
        )}
      </svg>
    </button>
  );
}
