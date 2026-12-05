import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { SEO, normalizeSiteUrl, robotsTxt, siteUrlTags, sitemapXml, verificationTags } from '../../build/seo';

const SITE = 'https://example.github.io/Before_you_share/';
const read = (p: string) => readFileSync(resolve(process.cwd(), p));

describe('site address', () => {
  it('normalises to an absolute address ending with "/"', () => {
    expect(normalizeSiteUrl('https://example.github.io/Before_you_share')).toBe(SITE);
    expect(normalizeSiteUrl('https://example.github.io/Before_you_share/?x=1#top')).toBe(SITE);
    expect(() => normalizeSiteUrl('ftp://example.com/')).toThrow();
    expect(() => normalizeSiteUrl('/relative/')).toThrow();
  });
});

describe('address-dependent tags', () => {
  const tags = siteUrlTags(SITE);
  const attr = (key: string, value: string) => tags.find((t) => t.attrs?.[key] === value);

  it('sets the canonical address and link-preview image', () => {
    expect(attr('rel', 'canonical')?.attrs?.href).toBe(SITE);
    expect(attr('property', 'og:url')?.attrs?.content).toBe(SITE);
    expect(attr('property', 'og:image')?.attrs?.content).toBe(`${SITE}social-preview.png`);
    expect(attr('name', 'twitter:image')?.attrs?.content).toBe(`${SITE}social-preview.png`);
  });

  it('adds valid WebApplication structured data that cannot break out of its element', () => {
    const ld = tags.find((t) => t.attrs?.type === 'application/ld+json')!;
    expect(ld.children).not.toContain('<');
    const data = JSON.parse(ld.children!);
    expect(data['@type']).toBe('WebApplication');
    expect(data.url).toBe(SITE);
    expect(data.offers.price).toBe('0');
  });
});

describe('sitemap and robots.txt', () => {
  it('lists the site with a date', () => {
    const xml = sitemapXml(SITE, new Date('2026-12-05T10:00:00Z'));
    expect(xml).toContain(`<loc>${SITE}</loc>`);
    expect(xml).toContain('<lastmod>2026-12-05</lastmod>');
    expect(xml.startsWith('<?xml')).toBe(true);
  });

  it('points robots.txt at the sitemap', () => {
    expect(robotsTxt(SITE)).toContain(`Sitemap: ${SITE}sitemap.xml`);
  });
});

describe('Google Search Console verification', () => {
  it('is optional', () => {
    expect(verificationTags(undefined)).toEqual([]);
    expect(verificationTags('  ')).toEqual([]);
  });
  it('accepts only the token, not a whole tag', () => {
    expect(verificationTags('AbC123_def-456ghi789')[0].attrs).toEqual({ name: 'google-site-verification', content: 'AbC123_def-456ghi789' });
    expect(() => verificationTags('<meta name="google-site-verification" content="x">')).toThrow();
  });
});

describe('index.html', () => {
  const html = read('index.html').toString('utf8');

  it('uses the same title and description as the SEO settings', () => {
    expect(html).toContain(`<title>${SEO.title}</title>`);
    expect(html.match(new RegExp(SEO.description.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'g'))).toHaveLength(3);
    expect(html).toContain('property="og:title"');
    expect(html).toContain('name="twitter:card" content="summary_large_image"');
  });

  it('has readable text for crawlers inside #root', () => {
    expect(html).toMatch(/<div id="root">\s*<!--[^]*?-->\s*<main class="seo-fallback">/);
    expect(html).toContain('<h1>Before You Share</h1>');
  });
});

describe('social preview image', () => {
  it('is a 1200×630 PNG under 1 MB', () => {
    const png = read('public/social-preview.png');
    expect([...png.subarray(1, 4)].map((c) => String.fromCharCode(c)).join('')).toBe('PNG');
    expect(png.readUInt32BE(16)).toBe(SEO.imageWidth);
    expect(png.readUInt32BE(20)).toBe(SEO.imageHeight);
    expect(png.length).toBeLessThan(1024 * 1024);
  });
});
