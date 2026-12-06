import { fileURLToPath, URL } from 'node:url';
import { defineConfig } from 'vitest/config';
import vue from '@vitejs/plugin-vue';

/**
 * `bun run dev:web` serves the app with hot reload and proxies the API — HTTP
 * and the room WebSockets — to `wrangler dev` on :8787. In production one
 * Worker serves both, so the app only ever talks to its own origin.
 */
export default defineConfig({
  plugins: [vue()],
  // The 3D table's chunk is Three.js itself (~550 KB raw, ~140 KB gzip), lazy
  // and fetched only by players on the 3D table. Warn above that, not at it.
  build: { chunkSizeWarningLimit: 600 },
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    proxy: { '/api': { target: 'http://127.0.0.1:8787', ws: true } },
  },
  test: {
    environment: 'jsdom',
    include: ['tests/**/*.test.ts'],
  },
});
