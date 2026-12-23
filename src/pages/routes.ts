import { useEffect, useState } from 'react';

// Pages are chosen by the URL hash (#/designer ...), so the static site works
// on GitHub Pages without a router or server-side rewrites.
export const ROUTES = [
  { path: '/', label: 'Home' },
  { path: '/designer', label: 'Designer' },
  { path: '/help', label: 'Help me choose' },
  { path: '/experiences', label: 'User experiences' },
  { path: '/protocol', label: 'Fabrication protocol' },
  { path: '/about', label: 'About / Cite' },
] as const;

export type RoutePath = (typeof ROUTES)[number]['path'];

function current(): RoutePath {
  // A query (e.g. #/protocol?route=maskless) does not change the page.
  const path = window.location.hash.replace(/^#/, '').split('?')[0] || '/';
  return (ROUTES.find((r) => r.path === path)?.path ?? '/') as RoutePath;
}

export function useRoute(): RoutePath {
  const [route, setRoute] = useState<RoutePath>(current);
  useEffect(() => {
    const onHash = () => {
      setRoute(current());
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return route;
}

export const href = (path: RoutePath) => `#${path}`;
