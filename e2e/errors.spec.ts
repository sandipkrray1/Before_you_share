import { expect, test } from '@playwright/test';
import { SCREEN, SCREEN_TEXTS, useOcrFixture } from './fixtures';
import { dragImage, expectAppState, makeSyntheticPng, uploadFile } from './helpers';

function pngHeader(width: number, height: number): Buffer {
  const b = Buffer.alloc(64);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]).copy(b, 0);
  b.write('IHDR', 12, 'ascii');
  b.writeUInt32BE(width, 16);
  b.writeUInt32BE(height, 20);
  return b;
}

test.describe('invalid files', () => {
  test('rejects unsupported, corrupt, oversized and too-many-pixel images, with retry', async ({ page }) => {
    await page.goto('/');

    await uploadFile(page, 'notes.png', Buffer.from('this is not an image'), 'image/png');
    await expectAppState(page, 'error');
    await expect(page.getByTestId('load-error')).toContainText('not a valid PNG or JPEG');

    await uploadFile(page, 'anim.gif', Buffer.from('GIF89a......'), 'image/gif');
    await expect(page.getByTestId('load-error')).toContainText('Unsupported file type');

    // Valid PNG signature and header but truncated data → decode fails.
    await uploadFile(page, 'broken.png', pngHeader(100, 100), 'image/png');
    await expect(page.getByTestId('load-error')).toContainText('damaged');

    // Header claims 10000×10000 (100 MP) → rejected before decoding.
    await uploadFile(page, 'huge.png', pngHeader(10000, 10000), 'image/png');
    await expect(page.getByTestId('load-error')).toContainText('megapixels');

    // Over the 10 MB file-size limit.
    const big = Buffer.concat([pngHeader(100, 100), Buffer.alloc(10 * 1024 * 1024)]);
    await uploadFile(page, 'big.png', big, 'image/png');
    await expect(page.getByTestId('load-error')).toContainText('maximum size is 10 MB');

    // Retry with a valid image recovers.
    await expect(page.getByRole('button', { name: 'Try another file' })).toBeVisible();
    await uploadFile(page, 'ok.png', await makeSyntheticPng(page, { width: 100, height: 80 }));
    await expectAppState(page, 'editing');
    await expect(page.getByTestId('load-error')).toHaveCount(0);
  });

  test('an invalid replacement keeps the current image', async ({ page }) => {
    await page.goto('/');
    await uploadFile(page, 'ok.png', await makeSyntheticPng(page, { width: 100, height: 80 }));
    await page.getByTestId('replace-input').setInputFiles({ name: 'bad.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('nope') });
    await expect(page.getByTestId('load-error')).toBeVisible();
    await expectAppState(page, 'editing');
    await expect(page.getByTestId('editor-canvas')).toBeVisible();
  });
});

// Mocked OCR failure.
test.describe('OCR failure', () => {
  test('shows an error with retry, and manual editing keeps working', async ({ page }) => {
    await useOcrFixture(page, { mode: 'fail', delayMs: 100 });
    await page.goto('/');
    await uploadFile(page, 'a.png', await makeSyntheticPng(page, { ...SCREEN, texts: SCREEN_TEXTS }));
    await page.getByTestId('scan-button').click();
    await expectAppState(page, 'scanFailed');
    await expect(page.getByTestId('scan-error')).toContainText('Text recognition failed');
    await expect(page.getByTestId('scan-button')).toHaveText('Retry scan');

    await dragImage(page, { x: 50, y: 50 }, { x: 200, y: 120 });
    await expect(page.getByTestId('manual-findings').getByTestId('finding')).toHaveCount(1);

    await page.getByTestId('scan-button').click();
    await expectAppState(page, 'scanFailed');
  });
});
