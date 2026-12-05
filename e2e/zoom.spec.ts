import { expect, test } from '@playwright/test';
import { comparePixels, downloadPng, dragImage, expectedRectForDrag, getView, makeSyntheticPng, regionRects, uploadFile } from './helpers';

test.describe('coordinate mapping under zoom, pan and resize', () => {
  test('covers the correct original-image pixels after zoom, pan and viewport resize', async ({ page }) => {
    await page.goto('/');
    const W = 1600;
    const H = 1000;
    const original = await makeSyntheticPng(page, { width: W, height: H });
    await uploadFile(page, 'big.png', original);
    const fitted = await getView(page);
    expect(fitted.scale).toBeLessThan(1); // displayed downscaled

    // Zoom in twice, then pan.
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await page.getByRole('button', { name: 'Zoom in' }).click();
    await expect.poll(async () => (await getView(page)).scale).toBeCloseTo(fitted.scale * 1.5625, 5);
    await page.getByRole('button', { name: 'Pan', exact: true }).click();
    const v0 = await getView(page);
    const start = { x: v0.box.x + v0.box.width / 2, y: v0.box.y + v0.box.height / 2 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x - 60, start.y - 40, { steps: 4 });
    await page.mouse.up();
    const v1 = await getView(page);
    expect(v1.offsetX).toBeCloseTo(v0.offsetX - 60, 0);
    expect(v1.offsetY).toBeCloseTo(v0.offsetY - 40, 0);

    // Draw while zoomed and panned. Pick an image point visible on screen.
    await page.getByRole('button', { name: 'Draw cover' }).click();
    const centreImg = { x: (v1.box.width / 2 - v1.offsetX) / v1.scale, y: (v1.box.height / 2 - v1.offsetY) / v1.scale };
    const p1 = { x: centreImg.x - 80, y: centreImg.y - 40 };
    const p2 = { x: centreImg.x + 50, y: centreImg.y + 30 };
    const drag1 = await dragImage(page, p1, p2);
    const expected1 = expectedRectForDrag(drag1.view, drag1.a, drag1.b, W, H);

    // Resize the viewport (layout changes, image refits on Fit), then draw again.
    const vp = page.viewportSize()!;
    await page.setViewportSize({ width: Math.max(360, Math.round(vp.width * 0.7)), height: vp.height });
    await page.getByRole('button', { name: 'Fit' }).click();
    const drag2 = await dragImage(page, { x: 1200, y: 700 }, { x: 1500, y: 950 });
    const expected2 = expectedRectForDrag(drag2.view, drag2.a, drag2.b, W, H);
    const after = await getView(page);
    expect([after.scale, after.offsetX, after.offsetY]).toEqual([drag2.view.scale, drag2.view.offsetX, drag2.view.offsetY]);

    const rects = (await regionRects(page)).map((r) => r.rect);
    expect(rects).toEqual([expected1, expected2]);

    const file = await downloadPng(page, () => page.getByTestId('download-button').click());
    const result = await comparePixels(page, original, file.buffer, rects);
    expect(result.exportedSize).toEqual([W, H]);
    expect(result.insideBad).toBe(0);
    expect(result.outsideBad).toBe(0);
  });

  test('touch drawing works and maps to image pixels', async ({ page, browserName }, testInfo) => {
    test.skip(testInfo.project.name !== 'mobile-chromium' || browserName !== 'chromium', 'touch emulation via CDP on mobile project');
    await page.goto('/');
    const original = await makeSyntheticPng(page, { width: 800, height: 600 });
    await uploadFile(page, 'touch.png', original);
    const v = await getView(page);
    const a = { x: v.box.x + v.offsetX + 100 * v.scale, y: v.box.y + v.offsetY + 100 * v.scale };
    const b = { x: v.box.x + v.offsetX + 400 * v.scale, y: v.box.y + v.offsetY + 300 * v.scale };
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: a.x, y: a.y }] });
    for (let i = 1; i <= 5; i++) {
      const t = i / 5;
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }] });
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    const expected = expectedRectForDrag(v, a, b, 800, 600);
    const [region] = await regionRects(page);
    expect(Math.abs(region.rect.x - expected.x)).toBeLessThanOrEqual(1);
    expect(Math.abs(region.rect.y - expected.y)).toBeLessThanOrEqual(1);
    expect(Math.abs(region.rect.width - expected.width)).toBeLessThanOrEqual(2);
    const file = await downloadPng(page, () => page.getByTestId('download-button').click());
    const result = await comparePixels(page, original, file.buffer, [region.rect]);
    expect(result.insideBad).toBe(0);
    expect(result.outsideBad).toBe(0);
  });
});
