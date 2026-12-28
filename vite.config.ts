import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';
import { staticPages } from './scripts/static-pages.ts';

export default defineConfig({
  plugins: [react(), staticPages()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  // Two dev servers at once (browser tests) need separate caches, or they break each other.
  ...(process.env.DEV_CACHE_DIR ? { cacheDir: process.env.DEV_CACHE_DIR } : {}),
  server: { host: true, port: 5173 },
});
