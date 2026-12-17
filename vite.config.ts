import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };

// `base: './'` makes every asset path relative, so the same build works at
// the root of a domain or under a GitHub Pages sub-path (/<repo-name>/).
export default defineConfig({
  base: './',
  plugins: [react()],
  // The app version, shown in field-test logs (services/platform.ts).
  define: { __APP_VERSION__: JSON.stringify(version) },
  build: {
    target: 'es2020',
    sourcemap: true,
  },
});
