import { defineConfig } from 'vite';

// Served from https://<user>.github.io/<repo>/, so assets need the repository name as base.
export default defineConfig({
  root: import.meta.dirname,
  base: process.env['SITE_BASE'] ?? './',
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    sourcemap: false,
  },
});
