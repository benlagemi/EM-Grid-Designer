/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// GitHub Pages serves the site at https://<user>.github.io/EM-Grid-Designer/,
// so the base path must match the repository name exactly.
export default defineConfig({
  base: '/EM-Grid-Designer/',
  plugins: [react()],
  test: {
    include: ['src/**/*.test.ts'],
  },
});
