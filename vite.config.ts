/// <reference types="vitest/config" />
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { robotsTxt, sitemapXml, siteUrlTags, verificationTags } from './build/seo';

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

/**
 * Search-engine tags, sitemap.xml and robots.txt. Needs SITE_URL (the public
 * address, set by the GitHub Pages workflow); without it only the static tags
 * in index.html are used. GOOGLE_SITE_VERIFICATION adds the Search Console tag.
 */
function seo(): Plugin {
  const siteUrl = process.env.SITE_URL?.trim();
  const google = process.env.GOOGLE_SITE_VERIFICATION;
  return {
    name: 'seo',
    apply: 'build',
    transformIndexHtml: {
      order: 'post',
      handler: () =>
        [...(siteUrl ? siteUrlTags(siteUrl) : []), ...verificationTags(google)].map((t) => ({
          tag: t.tag,
          attrs: t.attrs,
          children: t.children,
          injectTo: 'head' as const,
        })),
    },
    generateBundle() {
      if (!siteUrl) return;
      this.emitFile({ type: 'asset', fileName: 'sitemap.xml', source: sitemapXml(siteUrl, new Date()) });
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robotsTxt(siteUrl) });
    },
  };
}

export default defineConfig(({ mode }) => ({
  // Served from a sub-path on GitHub Pages (e.g. /Before_you_share/); "/" elsewhere.
  base: process.env.BASE_PATH || '/',
  plugins: [react(), cspMetaTag(), seo()],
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
