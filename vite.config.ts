/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Security headers are defined once in security-headers.json and mirrored in
// public/_headers (Netlify / Cloudflare Pages) and vercel.json. A unit test
// checks that the copies stay in sync.
const securityHeaders: Record<string, string> = JSON.parse(
  readFileSync(new URL('./security-headers.json', import.meta.url), 'utf8'),
);

const pkg: { version: string } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  build: {
    outDir: mode === 'e2e' ? 'dist-e2e' : 'dist',
    sourcemap: false,
  },
  // The dev server needs inline scripts for hot reloading, so only the
  // non-CSP headers are applied there. `vite preview` uses the full set,
  // matching production.
  server: {
    headers: Object.fromEntries(
      Object.entries(securityHeaders).filter(([k]) => k !== 'Content-Security-Policy'),
    ),
  },
  preview: {
    headers: securityHeaders,
  },
  test: {
    include: ['tests/unit/**/*.test.ts'],
    environment: 'jsdom',
  },
}));
