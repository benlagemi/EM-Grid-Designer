/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves the site at https://em-grid-designer.github.io/ (an
// organisation site, repository em-grid-designer.github.io), so it lives at
// the root and the base path is /.
export default defineConfig({
  base: '/',
  plugins: [react()],
  test: {
    include: ['src/**/*.test.ts'],
    // The engine tests build whole wafers (hundreds of grids, millions of
    // holes); on a slow or busy machine one test can take 10-20 s. A 60 s
    // limit keeps the suite reliable there and in CI. A real failure still
    // fails at once; a hang fails with Vitest's "timed out" message.
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
