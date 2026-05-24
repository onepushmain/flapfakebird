import { defineConfig } from 'vite';

// `base: './'` emits relative asset paths so the static build runs from any
// host or sub-path (GitHub Pages, Netlify, a plain file server) without config.
export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    outDir: 'dist',
  },
});
