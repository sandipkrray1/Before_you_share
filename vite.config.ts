/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

// Security headers are defined once in security-headers.json and mirrored in
// public/_headers (Netlify / Cloudflare Pages) and vercel.json. A unit test
// checks that the copies stay in sync.
const securityHeaders: Record<string, string> = JSON.parse(
  readFileSync(new URL('./security-headers.json', import.meta.url), 'utf8'),
);

const pkg: { version: string } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

// Directives that browsers only honour in an HTTP header, not in a <meta> tag.
const HEADER_ONLY_DIRECTIVES = new Set(['frame-ancestors', 'report-uri', 'report-to', 'sandbox']);

/** The Content-Security-Policy without directives a <meta> tag cannot carry. */
export function metaContentSecurityPolicy(policy: string): string {
  return policy
    .split(';')
    .map((d) => d.trim())
    .filter((d) => d && !HEADER_ONLY_DIRECTIVES.has(d.split(/\s+/)[0]))
    .join('; ');
}

/**
 * Hosts such as GitHub Pages cannot send custom HTTP headers, so production
 * builds also carry the Content-Security-Policy as a <meta> tag. Where the
 * host does send the headers (vite preview, Netlify, Vercel…) both apply.
 * Not used by the dev server, which needs inline scripts for hot reloading.
 */
function cspMetaTag(): Plugin {
  return {
    name: 'csp-meta-tag',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: () => [
        {
          tag: 'meta',
          attrs: {
            'http-equiv': 'Content-Security-Policy',
            content: metaContentSecurityPolicy(securityHeaders['Content-Security-Policy']),
          },
          injectTo: 'head-prepend',
        },
      ],
    },
  };
}

export default defineConfig(({ mode }) => ({
  // Served from a sub-path on GitHub Pages (e.g. /Before_you_share/); "/" elsewhere.
  base: process.env.BASE_PATH || '/',
  plugins: [react(), cspMetaTag()],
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
