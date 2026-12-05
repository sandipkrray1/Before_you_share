import { expect, test } from '@playwright/test';
import { FIXTURE_LINES, SCREEN, SCREEN_TEXTS, useOcrFixture } from './fixtures';
import { FAKE, comparePixels, downloadPng, dragImage, expectAppState, makeSyntheticPng, regionRects, uploadFile } from './helpers';

// These tests use the deterministic OCR fixture (mocked OCR), not Tesseract.
test.describe('automatic suggestions (mocked OCR)', () => {
  test('suggestions → deselect one → download covers only the selected ones', async ({ page }) => {
    await useOcrFixture(page, { mode: 'success', delayMs: 2500, lines: FIXTURE_LINES });
    await page.goto('/');
    const original = await makeSyntheticPng(page, { ...SCREEN, texts: SCREEN_TEXTS });
    await uploadFile(page, 'contacts.png', original);

    // A manual cover made before scanning must survive the scan.
    await dragImage(page, { x: 400, y: 300 }, { x: 560, y: 360 });

    await page.getByTestId('scan-button').click();
    await expectAppState(page, 'scanning');
    await expect(page.getByTestId('scan-progress')).toBeVisible();
    await expectAppState(page, 'editing');

    const auto = page.getByTestId('auto-findings').getByTestId('finding');
    await expect(auto).toHaveCount(3);
    await expect(page.getByRole('heading', { name: 'Possible sensitive information' })).toBeVisible();

    // Masked snippets only — raw values never appear in the page text.
    const panelText = await page.getByTestId('findings-panel').innerText();
    expect(panelText).toContain('j•••@e•••.com');
    expect(panelText).toContain('+91 ••••• •••10');
    expect(panelText).not.toContain(FAKE.email);
    expect(panelText).not.toContain('98765');
    expect(panelText).toContain('OCR text confidence');

    // All automatic findings start selected.
    let rects = await regionRects(page);
    expect(rects.filter((r) => r.category !== 'manual').every((r) => r.selected)).toBe(true);

    // Reject (deselect) the phone suggestion.
    await page.locator('[data-testid="finding"][data-category="phone"]').getByRole('checkbox').uncheck();
    await expect(page.locator('[data-testid="finding"][data-category="phone"]')).toHaveAttribute('data-selected', 'false');
    await expect(page.locator('[data-testid="finding"][data-category="phone"]')).toContainText('Not covered');

    rects = await regionRects(page);
    const covered = rects.filter((r) => r.selected).map((r) => r.rect);
    const phone = rects.find((r) => r.category === 'phone')!;
    expect(covered).toHaveLength(3); // 2 emails + manual

    // Detected boxes enclose the fixture word boxes (with bounded padding).
    const emailBox = rects.find((r) => r.category === 'email')!.rect;
    expect(emailBox.x).toBeLessThanOrEqual(112);
    expect(emailBox.x).toBeGreaterThanOrEqual(112 - 8);
    expect(emailBox.x + emailBox.width).toBeGreaterThanOrEqual(332);
    expect(phone.rect.x).toBeLessThanOrEqual(118);
    expect(phone.rect.x + phone.rect.width).toBeGreaterThanOrEqual(292);

    const file = await downloadPng(page, () => page.getByTestId('download-button').click());
    const result = await comparePixels(page, original, file.buffer, covered);
    expect(result.exportedSize).toEqual([SCREEN.width, SCREEN.height]);
    expect(result.insideBad).toBe(0);
    // Includes the deselected phone area: its pixels must be untouched.
    expect(result.outsideBad).toBe(0);
  });

  test('rescanning does not duplicate findings, keeps manual covers and remembers removals', async ({ page }) => {
    await useOcrFixture(page, { mode: 'success', delayMs: 100, lines: FIXTURE_LINES });
    await page.goto('/');
    await uploadFile(page, 'contacts.png', await makeSyntheticPng(page, { ...SCREEN, texts: SCREEN_TEXTS }));
    await dragImage(page, { x: 400, y: 300 }, { x: 560, y: 360 });
    await page.getByTestId('scan-button').click();
    await expect(page.getByTestId('auto-findings').getByTestId('finding')).toHaveCount(3);

    await page.locator('[data-testid="finding"][data-category="phone"]').getByRole('button', { name: /Remove/ }).click();
    await page.getByTestId('auto-findings').getByTestId('finding').first().getByRole('checkbox').uncheck();

    await page.getByRole('button', { name: 'Scan again' }).click();
    await expectAppState(page, 'editing');
    await expect(page.getByTestId('scanbar')).toContainText('2 possible sensitive items found');
    await expect(page.getByTestId('auto-findings').getByTestId('finding')).toHaveCount(2);
    await expect(page.getByTestId('manual-findings').getByTestId('finding')).toHaveCount(1);
    await expect(page.locator('[data-testid="finding"][data-category="phone"]')).toHaveCount(0);
    // The user's deselection is preserved.
    await expect(page.getByTestId('auto-findings').getByTestId('finding').first()).toHaveAttribute('data-selected', 'false');

    // Select all / Deselect all.
    await page.getByRole('button', { name: 'Select all', exact: true }).click();
    expect((await regionRects(page)).every((r) => r.selected)).toBe(true);
    await page.getByRole('button', { name: 'Deselect all', exact: true }).click();
    expect((await regionRects(page)).every((r) => !r.selected)).toBe(true);
  });

  test('shows the no-matches message when nothing is detected', async ({ page }) => {
    await useOcrFixture(page, { mode: 'success', delayMs: 50, lines: [[{ text: 'Hello', x: 10, y: 10, width: 50, height: 20 }]] });
    await page.goto('/');
    await uploadFile(page, 'plain.png', await makeSyntheticPng(page, { width: 200, height: 100 }));
    await page.getByTestId('scan-button').click();
    await expect(page.getByTestId('no-matches')).toHaveText(
      'No automatic matches found. Review the image and cover anything private manually.',
    );
  });
});

test.describe('account numbers (mocked OCR)', () => {
  test('labelled account numbers, on the same line or the next, are suggested and covered', async ({ page }) => {
    // Fake numbers only. Line 1: label and number together; lines 2–3: label above the number.
    const lines = [
      [
        { text: 'Account', x: 40, y: 60, width: 84, height: 26 },
        { text: '-', x: 130, y: 60, width: 8, height: 26 },
        { text: '134455656', x: 144, y: 60, width: 104, height: 26, confidence: 89 },
      ],
      [
        { text: 'A/c', x: 40, y: 140, width: 34, height: 26 },
        { text: 'No:', x: 80, y: 140, width: 36, height: 26 },
      ],
      [{ text: '50100123456789', x: 40, y: 180, width: 160, height: 26, confidence: 93 }],
      [
        { text: 'Order', x: 40, y: 260, width: 58, height: 26 },
        { text: '987654321', x: 104, y: 260, width: 104, height: 26 },
      ],
    ];
    await useOcrFixture(page, { mode: 'success', delayMs: 300, lines });
    await page.goto('/');
    const original = await makeSyntheticPng(page, {
      ...SCREEN,
      texts: [
        { text: 'Account - 134455656', x: 40, y: 60, size: 22 },
        { text: 'A/c No:', x: 40, y: 140, size: 22 },
        { text: '50100123456789', x: 40, y: 180, size: 22 },
        { text: 'Order 987654321', x: 40, y: 260, size: 22 },
      ],
    });
    await uploadFile(page, 'bank.png', original);
    await page.getByTestId('scan-button').click();

    const accounts = page.locator('[data-testid="finding"][data-category="account"]');
    await expect(accounts).toHaveCount(2);
    await expect(page.getByTestId('auto-findings').getByTestId('finding')).toHaveCount(2); // the order number is ignored
    const panelText = await page.getByTestId('findings-panel').innerText();
    expect(panelText).toContain('Account number');
    expect(panelText).toContain('•••••5656');
    expect(panelText).toContain('••••••••••6789');
    expect(panelText).not.toContain('134455656');
    expect(panelText).not.toContain('50100123456789');

    const rects = (await regionRects(page)).filter((r) => r.category === 'account');
    const [first, second] = rects.map((r) => r.rect);
    // Only the number is covered, not the "Account -" label.
    expect(first.x).toBeGreaterThan(130);
    expect(first.x).toBeLessThanOrEqual(144);
    expect(first.x + first.width).toBeGreaterThanOrEqual(248);
    // The number below "A/c No:" is covered on its own line.
    expect(second.y).toBeGreaterThan(160);
    expect(second.x + second.width).toBeGreaterThanOrEqual(200);

    const file = await downloadPng(page, () => page.getByTestId('download-button').click());
    const result = await comparePixels(page, original, file.buffer, [first, second]);
    expect(result.insideBad).toBe(0);
    expect(result.outsideBad).toBe(0);
  });
});
