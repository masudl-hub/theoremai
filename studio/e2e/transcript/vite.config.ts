import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const here = path.dirname(fileURLToPath(import.meta.url));
const studio = path.resolve(here, '../..');

/** Serves the transcript fixture (`main.tsx`) from the studio's install. */
export default defineConfig({
  root: here,
  oxc: { jsx: { runtime: 'automatic' } },
  resolve: { dedupe: ['react', 'react-dom', '@astryxdesign/core'] },
  server: { fs: { allow: [path.resolve(studio, '..')] } },
});
