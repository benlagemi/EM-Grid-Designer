import { useState } from 'react';
import { Designer } from './designer/Designer.tsx';
import { AboutPage, HomePage } from './pages/Pages.tsx';
import { ProtocolPage } from './pages/ProtocolPage.tsx';
import { HelpPage } from './pages/HelpPage.tsx';
import { ExperiencesPage } from './pages/ExperiencesPage.tsx';
import { ROUTES, href, useRoute } from './pages/routes.ts';
import type { DesignSpec } from './engine/index.ts';
import { Logo } from './components/Logo.tsx';
import { ThemeToggle } from './components/ThemeToggle.tsx';

export function App() {
  const route = useRoute();
  // A design handed to the Designer from "Help me choose" (key forces a fresh Designer).
  const [seed, setSeed] = useState<{ key: number; spec?: DesignSpec }>({ key: 0 });
  const openInDesigner = (spec: DesignSpec) => {
    setSeed((s) => ({ key: s.key + 1, spec }));
    window.location.hash = href('/designer');
  };
  return (
    <>
      <header className="site-header">
        <a className="site-title" href={href('/')}>
          <Logo />
          EM Grid Designer
        </a>
        <nav aria-label="Main">
          <ul className="site-nav">
            {ROUTES.filter((r) => r.path !== '/').map((r) => (
              <li key={r.path}>
                <a href={href(r.path)} aria-current={route === r.path ? 'page' : undefined}>
                  {r.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <ThemeToggle />
      </header>
      <main className="page-wide">
        {route === '/' && <HomePage />}
        {/* Kept mounted so the design survives a visit to another page. */}
        <div hidden={route !== '/designer'}>
          <Designer key={seed.key} initial={seed.spec} />
        </div>
        {route === '/help' && <HelpPage onOpen={openInDesigner} />}
        {route === '/experiences' && <ExperiencesPage onOpen={openInDesigner} />}
        {route === '/protocol' && <ProtocolPage />}
        {route === '/about' && <AboutPage />}
      </main>
    </>
  );
}
