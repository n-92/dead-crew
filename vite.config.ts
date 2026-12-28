import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';
import { directorPlugin } from './server/vite-plugin.ts';

export default defineConfig(({ mode }) => {
  // Keys stay on the server: only names starting with VITE_ ever reach the browser.
  for (const [name, value] of Object.entries(loadEnv(mode, process.cwd(), 'AI_'))) process.env[name] ??= value;
  return {
    base: './',
    plugins: [directorPlugin()],
    server: { port: 5191, strictPort: true },
    build: { chunkSizeWarningLimit: 900 },
    test: { include: ['tests/unit/**/*.test.ts'] },
  };
});
