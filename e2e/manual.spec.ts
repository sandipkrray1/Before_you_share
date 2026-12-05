import { expect, test } from '@playwright/test';
import {
  assertNoDataLeaves,
  comparePixels,
  downloadPng,
  dragImage,
  expectAppState,
  expectedRectForDrag,
  getView,
  makeSyntheticPng,
  recordRequests,
  regionRects,
  uploadFile,
} from './helpers';

test.describe('manual covering (no OCR)', () => {
  test('upload → manual cover → download replaces exactly the covered pixels', async ({ page, baseURL }) => {
    const requests = recordRequests(page);
    await page.goto('/');
    await expectAppState(page, 'empty');
    await expect(page.getByRole('heading', { name: 'Before You Share' })).toBeVisible();
    await expect(page.getByText('Hide private details before sharing screenshots.')).toBeVisible();

    const original = await makeSyntheticPng(page, { width: 480, height: 320 });
    await uploadFile(page, 'fake screen.png', original);
    await expectAppState(page, 'editing');

    // Draw cover is the default tool.
    const { a, b, view } = await dragImage(page, { x: 50.3, y: 40.6 }, { x: 210.2, y: 120.4 });
    const expected = expectedRectForDrag(view, a, b, 480, 320);
    // Adding a cover must not shift or refit the workspace.
    expect((await getView(page)).scale).toBe(view.scale);
    const [region] = await regionRects(page);
    expect(region.category).toBe('manual');
    expect(region.rect).toEqual(expected);

    const file = await downloadPng(page, () => page.getByTestId('download-button').click());
    expect(file.name).toBe('fake_screen_cleaned.png');
    const result = await comparePixels(page, original, file.buffer, [region.rect]);
    expect(result.exportedSize).toEqual([480, 320]);
    expect(result.inside).toBe(region.rect.width * region.rect.height);
    expect(result.insideBad).toBe(0);
    expect(result.outsideBad).toBe(0);

    // Nothing was uploaded: only same-origin GETs without bodies, and no OCR assets were needed.
    assertNoDataLeaves(requests, baseURL!);
    expect(requests.some((r) => r.url().includes('/ocr/'))).toBe(false);
  });

  test('select, move, resize, delete, undo/redo and keyboard shortcuts', async ({ page }) => {
    await page.goto('/');
    const original = await makeSyntheticPng(page, { width: 400, height: 300 });
    await uploadFile(page, 'shot.png', original);

    await dragImage(page, { x: 20, y: 20 }, { x: 120, y: 80 });
    await dragImage(page, { x: 200, y: 150 }, { x: 300, y: 250 });
    await expect(page.getByTestId('finding')).toHaveCount(2);

    // Tiny accidental drags are ignored.
    await dragImage(page, { x: 350, y: 20 }, { x: 351, y: 21 });
    await expect(page.getByTestId('finding')).toHaveCount(2);

    // Select tool → move the first region.
    await page.getByRole('button', { name: 'Select', exact: true }).click();
    await dragImage(page, { x: 70, y: 50 }, { x: 90, y: 60 });
    let rects = await regionRects(page);
    expect(rects[0].rect.x).toBeGreaterThanOrEqual(38);
    expect(rects[0].rect.x).toBeLessThanOrEqual(42);

    // Resize via the bottom-right handle of the focused region.
    const r0 = rects[0].rect;
    await dragImage(page, { x: r0.x + r0.width, y: r0.y + r0.height }, { x: r0.x + r0.width + 30, y: r0.y + r0.height + 20 });
    rects = await regionRects(page);
    expect(rects[0].rect.width).toBeGreaterThan(r0.width + 20);

    // Moving cannot push a region outside the image.
    await dragImage(page, { x: 250, y: 200 }, { x: 600, y: 500 });
    rects = await regionRects(page);
    expect(rects[1].rect.x + rects[1].rect.width).toBeLessThanOrEqual(400);
    expect(rects[1].rect.y + rects[1].rect.height).toBeLessThanOrEqual(300);

    // Delete key removes the focused region; Ctrl/Cmd+Z restores it; redo removes again.
    await page.getByTestId('editor-canvas').focus();
    await page.keyboard.press('Delete');
    await expect(page.getByTestId('finding')).toHaveCount(1);
    await page.keyboard.press('ControlOrMeta+z');
    await expect(page.getByTestId('finding')).toHaveCount(2);
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+Shift+z' : 'Control+y');
    await expect(page.getByTestId('finding')).toHaveCount(1);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('finding')).toHaveCount(2);

    // Shortcuts are not intercepted while a form control has focus.
    await page.getByTestId('finding').first().getByRole('checkbox').focus();
    await page.keyboard.press('Delete');
    await expect(page.getByTestId('finding')).toHaveCount(2);

    // Escape cancels a drawing in progress.
    await page.getByRole('button', { name: 'Draw cover' }).click();
    const canvas = (await page.getByTestId('editor-canvas').boundingBox())!;
    await page.mouse.move(canvas.x + 30, canvas.y + 30);
    await page.mouse.down();
    await page.mouse.move(canvas.x + 120, canvas.y + 120, { steps: 3 });
    await expect(page.getByTestId('editor-canvas')).toHaveAttribute('data-gesture', 'draw');
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await expect(page.getByTestId('finding')).toHaveCount(2);

    // Reset removes everything and is undoable.
    await page.getByRole('button', { name: 'Reset' }).click();
    await expect(page.getByTestId('finding')).toHaveCount(0);
    await page.getByRole('button', { name: 'Undo' }).click();
    await expect(page.getByTestId('finding')).toHaveCount(2);
  });

  test('preview shows the flattened result; deselected covers are not applied; no-cover warning', async ({ page }) => {
    await page.goto('/');
    const original = await makeSyntheticPng(page, { width: 300, height: 200 });
    await uploadFile(page, 'p.png', original);
    await dragImage(page, { x: 10, y: 10 }, { x: 100, y: 60 });
    await page.getByTestId('finding').getByRole('checkbox').uncheck();
    await expect(page.getByTestId('no-selection-note')).toBeVisible();

    await page.getByTestId('preview-button').click();
    await expectAppState(page, 'previewing');
    await expect(page.getByTestId('preview-dialog')).toBeVisible();
    await expect(page.getByTestId('no-cover-warning')).toContainText('will contain no covering');
    await expect(page.getByText('Check the preview before sharing. Automatic detection may miss details.').first()).toBeVisible();

    const file = await downloadPng(page, () => page.getByTestId('preview-download').click());
    const result = await comparePixels(page, original, file.buffer, []);
    expect(result.outsideBad).toBe(0); // identical to the original

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('preview-dialog')).toHaveCount(0);
    await expectAppState(page, 'editing');
  });

  test('custom cover colour is applied opaquely', async ({ page }) => {
    await page.goto('/');
    const original = await makeSyntheticPng(page, { width: 200, height: 150 });
    await uploadFile(page, 'c.png', original);
    await page.getByRole('button', { name: 'White cover' }).click();
    await dragImage(page, { x: 20, y: 20 }, { x: 80, y: 70 });
    const [region] = await regionRects(page);
    const file = await downloadPng(page, () => page.getByTestId('download-button').click());
    const result = await comparePixels(page, original, file.buffer, [region.rect], [255, 255, 255]);
    expect(result.insideBad).toBe(0);
    expect(result.outsideBad).toBe(0);
  });

  test('nothing is persisted to browser storage', async ({ page }) => {
    await page.goto('/');
    const original = await makeSyntheticPng(page, { width: 200, height: 150 });
    await uploadFile(page, 's.png', original);
    await dragImage(page, { x: 20, y: 20 }, { x: 80, y: 70 });
    await downloadPng(page, () => page.getByTestId('download-button').click());
    const storage = await page.evaluate(async () => ({
      local: localStorage.length,
      session: sessionStorage.length,
      cookies: document.cookie,
      idb: (await indexedDB.databases()).length,
      sw: 'serviceWorker' in navigator ? (await navigator.serviceWorker.getRegistrations()).length : 0,
      caches: 'caches' in window ? (await caches.keys()).length : 0,
    }));
    expect(storage).toEqual({ local: 0, session: 0, cookies: '', idb: 0, sw: 0, caches: 0 });
  });
});
