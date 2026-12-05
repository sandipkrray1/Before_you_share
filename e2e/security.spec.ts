import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';

const headers: Record<string, string> = JSON.parse(readFileSync(new URL('../security-headers.json', import.meta.url), 'utf8'));

test('built page carries the CSP as a <meta> tag for hosts without custom headers (GitHub Pages)', async ({ page }) => {
  const response = await page.goto('/');
  // vite preview still sends the full header policy.
  expect(response!.headers()['content-security-policy']).toBe(headers['Content-Security-Policy']);

  const meta = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
  const expected = headers['Content-Security-Policy']
    .split(';')
    .map((d) => d.trim())
    .filter((d) => d && !d.startsWith('frame-ancestors'))
    .join('; ');
  expect(meta).toBe(expected);
  expect(meta).not.toContain('frame-ancestors'); // header-only; browsers warn if it is in a <meta>

  // It must come before any script so it applies to them.
  const order = await page.evaluate(() => {
    const els = [...document.head.children];
    const csp = els.findIndex((e) => e.getAttribute('http-equiv') === 'Content-Security-Policy');
    const script = els.findIndex((e) => e.tagName === 'SCRIPT');
    return { csp, script };
  });
  expect(order.csp).toBeGreaterThanOrEqual(0);
  if (order.script >= 0) expect(order.csp).toBeLessThan(order.script);
});
