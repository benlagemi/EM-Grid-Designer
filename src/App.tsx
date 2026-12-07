import { Designer } from './designer/Designer.tsx';
import { AboutPage, HelpPage, HomePage, ProtocolPage } from './pages/Pages.tsx';
import { ROUTES, href, useRoute } from './pages/routes.ts';

export function App() {
  const route = useRoute();
  return (
    <>
      <header className="site-header">
        <a className="site-title" href={href('/')}>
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
      </header>
      <main className="page-wide">
        {route === '/' && <HomePage />}
        {/* Kept mounted so the design survives a visit to another page. */}
        <div hidden={route !== '/designer'}>
          <Designer />
        </div>
        {route === '/help' && <HelpPage />}
        {route === '/protocol' && <ProtocolPage />}
        {route === '/about' && <AboutPage />}
      </main>
    </>
  );
}
