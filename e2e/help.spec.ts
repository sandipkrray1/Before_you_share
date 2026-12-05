import { expect, test } from '@playwright/test';
import { readdirSync } from 'node:fs';
import { assertNoDataLeaves, dragImage, getView, makeSyntheticPng, recordRequests, regionRects, uploadFile } from './helpers';

// Demo ids from the shipped files (a unit test checks they match the help content).
const DEMO_IDS = readdirSync(new URL('../public/demo/', import.meta.url)).filter((f) => f.endsWith('.webm')).map((f) => f.replace(/\.webm$/, ''));

test.describe('help menu', () => {
  test('keyboard: open menu, enter the Demo video submenu and play a demo', async ({ page, baseURL }) => {
    const requests = recordRequests(page);
    await page.goto('/');
    const button = page.getByTestId('help-button');
    await button.focus();
    await page.keyboard.press('Enter');
    const menu = page.getByTestId('help-menu');
    await expect(menu).toBeVisible();
    await expect(button).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByRole('menuitem', { name: 'Getting started' })).toBeFocused();

    // Move down to "Demo video" and open its submenu with ArrowRight.
    for (let i = 0; i < 5; i++) await page.keyboard.press('ArrowDown');
    const demoItem = page.getByRole('menuitem', { name: 'Demo video' });
    await expect(demoItem).toBeFocused();
    await page.keyboard.press('ArrowRight');
    const sub = page.getByTestId('help-submenu-demos');
    await expect(sub).toBeVisible();
    await expect(sub.getByRole('menuitem')).toHaveCount(DEMO_IDS.length);
    await expect(sub.getByRole('menuitem', { name: 'How to upload an image' })).toBeFocused();

    // ArrowLeft returns to the parent item; Escape closes the menu.
    await page.keyboard.press('ArrowLeft');
    await expect(sub).toBeHidden();
    await expect(demoItem).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(button).toBeFocused();

    // Open a demo with the mouse.
    await button.click();
    await page.getByRole('menuitem', { name: 'Demo video' }).click();
    await page.getByRole('menuitem', { name: 'How to download the cleaned image' }).click();
    const dialog = page.getByTestId('help-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole('heading', { name: 'Demo video: How to download the cleaned image' })).toBeVisible();
    const video = page.getByTestId('demo-video');
    await expect(video).toHaveAttribute('data-demo', 'download');
    await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.readyState), { timeout: 10_000 }).toBeGreaterThanOrEqual(1);
    expect(await video.evaluate((v: HTMLVideoElement) => v.duration)).toBeGreaterThan(5);

    // Next / list navigation switches the video.
    await dialog.locator('[data-demo-link="manual-cover"]').click();
    await expect(video).toHaveAttribute('data-demo', 'manual-cover');

    // Closing returns focus to the Help button.
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(button).toBeFocused();

    assertNoDataLeaves(requests, baseURL!);
    expect(requests.some((r) => r.url().includes('/demo/download.webm'))).toBe(true);
  });

  test('every demo video is playable under the production CSP', async ({ page }) => {
    await page.goto('/');
    const results = await page.evaluate(async (ids) => {
      const out: { id: string; ok: boolean; duration: number; width: number }[] = [];
      for (const id of ids) {
        const v = document.createElement('video');
        v.muted = true;
        v.preload = 'metadata';
        const r = await new Promise<{ ok: boolean; duration: number; width: number }>((resolve) => {
          v.onloadedmetadata = () => resolve({ ok: true, duration: v.duration, width: v.videoWidth });
          v.onerror = () => resolve({ ok: false, duration: 0, width: 0 });
          v.src = `/demo/${id}.webm`;
        });
        out.push({ id, ...r });
        v.removeAttribute('src');
        v.load();
      }
      return out;
    }, DEMO_IDS);
    for (const r of results) {
      expect(r.ok, r.id).toBe(true);
      expect(r.width, r.id).toBe(1280);
      // Some WebM recordings report Infinity until fully read; either way it must not be tiny.
      expect(r.duration, r.id).toBeGreaterThan(5);
    }
  });

  test('Buttons and features submenu jumps to the chosen section; About shows the version', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('help-button').click();
    await page.getByRole('menuitem', { name: 'Buttons and features' }).click();
    await page.getByTestId('help-submenu-buttons').getByRole('menuitem', { name: 'Areas to cover list' }).click();
    const dialog = page.getByTestId('help-dialog');
    await expect(dialog).toHaveAttribute('data-topic', 'buttons');
    const heading = dialog.getByRole('heading', { name: 'Areas to cover list' });
    await expect(heading).toBeFocused();
    await expect(heading).toBeInViewport();
    await expect(dialog.getByTestId('help-group-list')).toContainText('Show');

    await dialog.getByRole('button', { name: 'About the app' }).click();
    await expect(dialog.getByRole('heading', { name: 'About Before You Share' })).toBeVisible();
    await expect(dialog.getByTestId('app-version')).toHaveText(/^\d+\.\d+\.\d+$/);

    await dialog.getByRole('button', { name: 'Manual selection' }).click();
    await expect(dialog.getByRole('heading', { name: 'How to do manual selection' })).toBeVisible();
    await dialog.getByTestId('help-close').click();
    await expect(dialog).toBeHidden();
  });

  test('F1 opens help, and editor shortcuts are disabled while it is open', async ({ page }) => {
    await page.goto('/');
    await uploadFile(page, 'shot.png', await makeSyntheticPng(page, { width: 400, height: 300 }));
    await dragImage(page, { x: 40, y: 40 }, { x: 160, y: 100 });
    await expect(page.getByTestId('finding')).toHaveCount(1);

    await page.keyboard.press('F1');
    const dialog = page.getByTestId('help-dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('data-topic', 'start');
    // Delete must not remove the highlighted cover behind the dialog.
    await page.keyboard.press('Delete');
    await page.keyboard.press('Control+z');
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.getByTestId('finding')).toHaveCount(1);

    // "?" also opens it.
    await page.keyboard.press('Shift+Slash');
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();

    // Closing the Preview window also returns focus to the button that opened it.
    await page.getByTestId('preview-button').click();
    await expect(page.getByTestId('preview-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('preview-dialog')).toBeHidden();
    await expect(page.getByTestId('preview-button')).toBeFocused();
  });

  test('"Show" moves the view to an off-screen cover', async ({ page }) => {
    await page.goto('/');
    await uploadFile(page, 'big.png', await makeSyntheticPng(page, { width: 1200, height: 800 }));
    await dragImage(page, { x: 20, y: 20 }, { x: 120, y: 70 });
    await page.keyboard.press('Escape');
    for (let i = 0; i < 6; i++) await page.getByRole('button', { name: 'Zoom in' }).click();

    const [{ rect }] = await regionRects(page);
    const onScreen = async () => {
      const v = await getView(page);
      const x0 = v.offsetX + rect.x * v.scale;
      const y0 = v.offsetY + rect.y * v.scale;
      const x1 = x0 + rect.width * v.scale;
      const y1 = y0 + rect.height * v.scale;
      return x0 >= 0 && y0 >= 0 && x1 <= v.box.width && y1 <= v.box.height;
    };
    expect(await onScreen()).toBe(false);
    const before = (await getView(page)).scale;

    await page.getByRole('button', { name: /^Show Manual cover/ }).click();
    await expect(page.getByTestId('finding')).toHaveAttribute('data-focused', 'true');
    await expect.poll(onScreen).toBe(true);
    expect((await getView(page)).scale).toBe(before); // small cover: zoom unchanged
  });
});

test.describe('help menu on mobile', () => {
  test.skip(({ isMobile }) => !isMobile, 'mobile layout only');

  test('menu and submenu stay inside the screen', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('help-button').click();
    await page.getByRole('menuitem', { name: 'Demo video' }).click();
    const menu = page.getByTestId('help-menu');
    const box = (await menu.boundingBox())!;
    const width = page.viewportSize()!.width;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    await page.getByRole('menuitem', { name: 'How to scan an image for covers' }).click();
    await expect(page.getByTestId('demo-video')).toHaveAttribute('data-demo', 'scan');
  });
});
