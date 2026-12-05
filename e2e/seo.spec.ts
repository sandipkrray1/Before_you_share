import { expect, test } from '@playwright/test';

test('search-engine text is in the HTML and is replaced by the app once it starts', async ({ page, request }) => {
  // Raw HTML (what a crawler without JavaScript sees).
  const html = await (await request.get('/')).text();
  expect(html).toContain('<title>Before You Share – Hide private details in screenshots</title>');
  expect(html).toContain('class="seo-fallback"');
  expect(html).toContain('labelled account numbers');

  await page.goto('/');
  await expect(page).toHaveTitle('Before You Share – Hide private details in screenshots');
  await expect(page.getByTestId('app')).toBeVisible();
  await expect(page.locator('.seo-fallback')).toHaveCount(0);
  await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
  await expect(page.locator('meta[name="description"]')).toHaveAttribute('content', /never uploaded/);
});
