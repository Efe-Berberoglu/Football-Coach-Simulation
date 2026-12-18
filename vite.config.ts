import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';
import { pwaPlugin } from './tools/pwa.ts';

export default defineConfig({
  // Relative URLs, so the build also works from the Android WebView.
  base: './',
  plugins: [react(), tailwindcss(), pwaPlugin()],
  worker: { format: 'es' },
  test: { include: ['tests/**/*.test.{ts,tsx}'], testTimeout: 30_000 },
});
