import { Designer } from './designer/Designer.tsx';

export function App() {
  return (
    <>
      <header className="site-header">
        <span className="site-title">EM Grid Designer</span>
        <span className="site-tagline">Design custom EM grids and download a GDS file for maskless lithography</span>
      </header>
      <main className="page-wide">
        <Designer />
      </main>
    </>
  );
}
