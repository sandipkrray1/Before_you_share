/**
 * Search-engine and link-preview metadata, added at build time.
 *
 * Tags that need the site's public address (canonical URL, share image,
 * structured data, sitemap) are only produced when SITE_URL is set, e.g.
 * SITE_URL=https://sandipkrray1.github.io/Before_you_share/ — the GitHub
 * Pages workflow sets it automatically.
 */

export const SEO = {
  name: 'Before You Share',
  title: 'Before You Share – Hide private details in screenshots',
  description:
    'Free tool to hide email addresses, phone numbers and account numbers in screenshots before sharing. Works in your browser — your image is never uploaded.',
  image: 'social-preview.png',
  imageAlt: 'Before You Share: a screenshot with email, phone and account number covered by black bars',
  imageWidth: 1200,
  imageHeight: 630,
} as const;

export interface HeadTag {
  tag: string;
  attrs?: Record<string, string>;
  children?: string;
}

/** Make sure the address is absolute and ends with "/". */
export function normalizeSiteUrl(siteUrl: string): string {
  const url = new URL(siteUrl);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new Error(`SITE_URL must be http(s): ${siteUrl}`);
  url.hash = '';
  url.search = '';
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  return url.href;
}

/** Tags that depend on the public address of the site. */
export function siteUrlTags(siteUrl: string): HeadTag[] {
  const site = normalizeSiteUrl(siteUrl);
  const image = new URL(SEO.image, site).href;
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: SEO.name,
    url: site,
    description: SEO.description,
    applicationCategory: 'UtilitiesApplication',
    operatingSystem: 'Any (runs in a web browser)',
    browserRequirements: 'Requires JavaScript and WebAssembly',
    offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    image,
  };
  return [
    { tag: 'link', attrs: { rel: 'canonical', href: site } },
    { tag: 'meta', attrs: { property: 'og:url', content: site } },
    { tag: 'meta', attrs: { property: 'og:image', content: image } },
    { tag: 'meta', attrs: { property: 'og:image:width', content: String(SEO.imageWidth) } },
    { tag: 'meta', attrs: { property: 'og:image:height', content: String(SEO.imageHeight) } },
    { tag: 'meta', attrs: { property: 'og:image:alt', content: SEO.imageAlt } },
    { tag: 'meta', attrs: { name: 'twitter:image', content: image } },
    // JSON-LD is data, not executed script, so the CSP does not block it.
    // "<" is escaped so the text can never close the element.
    {
      tag: 'script',
      attrs: { type: 'application/ld+json' },
      children: JSON.stringify(jsonLd).replace(/</g, '\\u003c'),
    },
  ];
}

/** Google Search Console "HTML tag" verification, if a token is configured. */
export function verificationTags(googleToken?: string): HeadTag[] {
  const token = googleToken?.trim();
  if (!token) return [];
  if (!/^[\w-]{10,100}$/.test(token)) throw new Error('GOOGLE_SITE_VERIFICATION should be just the token from the content="…" attribute');
  return [{ tag: 'meta', attrs: { name: 'google-site-verification', content: token } }];
}

export function sitemapXml(siteUrl: string, lastModified: Date): string {
  const site = normalizeSiteUrl(siteUrl);
  const day = lastModified.toISOString().slice(0, 10);
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    '  <url>',
    `    <loc>${site}</loc>`,
    `    <lastmod>${day}</lastmod>`,
    '  </url>',
    '</urlset>',
    '',
  ].join('\n');
}

/**
 * robots.txt for hosts that serve the site at the domain root. (On a GitHub
 * Pages project site the domain's /robots.txt belongs to the user site, so
 * submit the sitemap in Search Console instead.)
 */
export function robotsTxt(siteUrl: string): string {
  return `User-agent: *\nAllow: /\n\nSitemap: ${new URL('sitemap.xml', normalizeSiteUrl(siteUrl)).href}\n`;
}
