import { expect, test } from '@playwright/test';
import { FIXTURE_LINES, SCREEN, SCREEN_TEXTS, ocrStats, useOcrFixture } from './fixtures';
import { expectAppState, makeSyntheticPng, replaceFile, uploadFile } from './helpers';

// Mocked OCR: the fixture lets us hold a scan "in progress" deterministically.
test.describe('clearing or replacing the image while OCR is running', () => {
  test('clear during a scan stops OCR and leaves nothing behind', async ({ page }) => {
    await useOcrFixture(page, { mode: 'hang' });
    await page.goto('/');
    await uploadFile(page, 'a.png', await makeSyntheticPng(page, { ...SCREEN, texts: SCREEN_TEXTS }));
    await page.getByTestId('scan-button').click();
    await expectAppState(page, 'scanning');
    // Duplicate scans are impossible while scanning (button replaced by Cancel).
    await expect(page.getByTestId('scan-button')).toHaveCount(0);

    await page.getByTestId('clear-image').click();
    await expectAppState(page, 'empty');
    await expect(page.getByTestId('upload-area')).toBeVisible();
    expect(await ocrStats(page)).toMatchObject({ started: 1, aborted: 1, completed: 0 });
  });

  test('replacing the image during a scan discards the stale results', async ({ page }) => {
    await useOcrFixture(page, { mode: 'success', delayMs: 1500, lines: FIXTURE_LINES });
    await page.goto('/');
    await uploadFile(page, 'first.png', await makeSyntheticPng(page, { ...SCREEN, texts: SCREEN_TEXTS }));
    await page.getByTestId('scan-button').click();
    await expectAppState(page, 'scanning');

    await replaceFile(page, 'second.png', await makeSyntheticPng(page, { width: 320, height: 240 }));
    await expectAppState(page, 'editing');
    await expect(page.getByTestId('status')).toContainText('second.png');
    // Wait past the first scan's completion time: its results must not appear.
    await page.waitForTimeout(2000);
    await expect(page.getByTestId('finding')).toHaveCount(0);
    await expect(page.getByTestId('scan-button')).toHaveText('Scan image');
    const stats = await ocrStats(page);
    expect(stats?.aborted).toBe(1);
  });

  test('cancel scan keeps manual editing available and allows rescanning', async ({ page }) => {
    await useOcrFixture(page, { mode: 'hang' });
    await page.goto('/');
    await uploadFile(page, 'a.png', await makeSyntheticPng(page, { ...SCREEN, texts: SCREEN_TEXTS }));
    await page.getByTestId('scan-button').click();
    await page.getByTestId('cancel-scan').click();
    await expectAppState(page, 'scanCancelled');
    await expect(page.getByText('Scan cancelled. Your covers are unchanged.').first()).toBeVisible();
    await expect(page.getByTestId('scan-button')).toHaveText('Scan again');
  });
});
