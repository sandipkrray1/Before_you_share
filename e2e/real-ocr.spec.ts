import { expect, test } from '@playwright/test';
import { FAKE, assertNoDataLeaves, comparePixels, downloadPng, makeSyntheticPng, recordRequests, regionRects, uploadFile } from './helpers';

/**
 * REAL OCR smoke test: no fixture is injected, so the app runs Tesseract.js
 * with the self-hosted worker, WASM core and English data, under the
 * production Content-Security-Policy served by `vite preview`.
 */
test.describe('real OCR (Tesseract.js)', () => {
  test.setTimeout(180_000);

  test('detects a fake email, phone number and account number, using only app-hosted assets', async ({ page, baseURL }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chromium', 'real OCR smoke test runs once, on desktop');
    const requests = recordRequests(page);
    const consoleErrors: string[] = [];
    page.on('console', (m) => {
      if (m.type() === 'error') consoleErrors.push(m.text());
    });

    await page.goto('/');
    const original = await makeSyntheticPng(page, {
      width: 900,
      height: 360,
      noise: false,
      texts: [
        { text: `Email: ${FAKE.email}`, x: 30, y: 40, size: 34 },
        { text: `Phone: ${FAKE.phone}`, x: 30, y: 140, size: 34 },
        { text: `Account - ${FAKE.account}`, x: 30, y: 240, size: 34 },
      ],
    });
    await uploadFile(page, 'real-ocr.png', original);
    await page.getByTestId('scan-button').click();
    await expect(page.getByTestId('app')).toHaveAttribute('data-app-state', 'editing', { timeout: 150_000 });
    await expect(page.getByTestId('scan-error')).toHaveCount(0);

    const rects = await regionRects(page);
    const email = rects.find((r) => r.category === 'email');
    const phone = rects.find((r) => r.category === 'phone');
    const account = rects.find((r) => r.category === 'account');
    expect(email, 'email detected by real OCR').toBeTruthy();
    expect(phone, 'phone detected by real OCR').toBeTruthy();
    expect(account, 'account number detected by real OCR').toBeTruthy();
    expect(rects.filter((r) => r.category !== 'manual')).toHaveLength(3);
    // Boxes sit on the right rows (text drawn at y=40 and y=140, 34px).
    expect(email!.rect.y).toBeLessThan(50);
    expect(email!.rect.y + email!.rect.height).toBeGreaterThan(65);
    expect(phone!.rect.y).toBeLessThan(150);
    expect(phone!.rect.y + phone!.rect.height).toBeGreaterThan(165);
    expect(account!.rect.y).toBeLessThan(250);
    expect(account!.rect.y + account!.rect.height).toBeGreaterThan(265);
    expect(account!.rect.x).toBeGreaterThan(150); // the "Account -" label stays visible

    // Export with a grey cover so any uncovered black glyph pixels are detectable.
    await page.getByRole('button', { name: 'Grey cover' }).click();
    const file = await downloadPng(page, () => page.getByTestId('download-button').click());
    const result = await comparePixels(page, original, file.buffer, rects.map((r) => r.rect), [107, 114, 128]);
    expect(result.insideBad).toBe(0);
    expect(result.outsideBad).toBe(0);

    // No dark text pixels remain to the right of each label on those rows:
    // the OCR boxes fully cover the fake email and phone glyphs.
    const leftover = await page.evaluate(
      async ({ b64, bands }) => {
        const bin = atob(b64);
        const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
        const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const c = document.createElement('canvas');
        c.width = bmp.width;
        c.height = bmp.height;
        const ctx = c.getContext('2d')!;
        ctx.drawImage(bmp, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height).data;
        return bands.map(({ x0, y0, y1 }) => {
          let dark = 0;
          for (let y = y0; y < y1; y++)
            for (let x = x0; x < c.width; x++) {
              const i = (y * c.width + x) * 4;
              if (d[i] < 60 && d[i + 1] < 60 && d[i + 2] < 60) dark++;
            }
          return dark;
        });
      },
      {
        b64: file.buffer.toString('base64'),
        bands: [
          { x0: email!.rect.x, y0: 30, y1: 95 },
          { x0: phone!.rect.x, y0: 130, y1: 195 },
          { x0: account!.rect.x, y0: 230, y1: 295 },
        ],
      },
    );
    expect(leftover).toEqual([0, 0, 0]);

    // Network: only same-origin GETs, no bodies; OCR assets come from /ocr/.
    assertNoDataLeaves(requests, baseURL!);
    const ocrPaths = requests.map((r) => new URL(r.url()).pathname).filter((p) => p.startsWith('/ocr/'));
    expect(ocrPaths).toContain('/ocr/worker.min.js');
    expect(ocrPaths).toContain('/ocr/lang/eng.traineddata.gz');
    expect(ocrPaths.some((p) => /^\/ocr\/core\/tesseract-core-.*lstm\.wasm\.js$/.test(p))).toBe(true);
    expect(requests.some((r) => /jsdelivr|unpkg|cdn/.test(r.url()))).toBe(false);

    // Nothing written to IndexedDB (Tesseract cacheMethod "none").
    expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(0);
    // No CSP violations or other errors.
    expect(consoleErrors).toEqual([]);
  });
});
