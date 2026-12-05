import { expect, type Page, type Request } from '@playwright/test';
import { readFile } from 'node:fs/promises';

/** All personal data used in tests is fake. */
export const FAKE = {
  email: 'jane.doe@example.com',
  email2: 'sam.test@example.org',
  phone: '+91 98765 43210',
  account: '134455656',
};

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface TextSpec {
  text: string;
  x: number;
  y: number;
  size: number;
}

/**
 * Create a synthetic PNG in the browser: deterministic pseudo-random noise
 * (so any unintended pixel change is detectable) plus optional text drawn on
 * white panels. Returns PNG bytes.
 */
export async function makeSyntheticPng(
  page: Page,
  opts: { width: number; height: number; texts?: TextSpec[]; noise?: boolean },
): Promise<Buffer> {
  const b64 = await page.evaluate(async ({ width, height, texts, noise }) => {
    const c = document.createElement('canvas');
    c.width = width;
    c.height = height;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(width, height);
    let seed = 12345;
    for (let i = 0; i < img.data.length; i += 4) {
      if (noise) {
        seed = (seed * 1103515245 + 12345) & 0x7fffffff;
        img.data[i] = seed & 0xff;
        img.data[i + 1] = (seed >> 8) & 0xff;
        img.data[i + 2] = (seed >> 16) & 0xff;
      } else {
        img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      }
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    for (const t of texts ?? []) {
      ctx.font = `${t.size}px Arial, sans-serif`;
      const w = ctx.measureText(t.text).width;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(t.x - 6, t.y - 6, w + 12, t.size * 1.4 + 12);
      ctx.fillStyle = '#000000';
      ctx.textBaseline = 'top';
      ctx.fillText(t.text, t.x, t.y);
    }
    const blob: Blob = await new Promise((r) => c.toBlob((b) => r(b!), 'image/png'));
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  }, { texts: [], noise: true, ...opts });
  return Buffer.from(b64, 'base64');
}

export async function uploadFile(page: Page, name: string, buffer: Buffer, mimeType = 'image/png') {
  const input = (await page.getByTestId('file-input').count()) > 0 ? page.getByTestId('file-input') : page.getByTestId('replace-input');
  await input.setInputFiles({ name, mimeType, buffer });
}

export async function replaceFile(page: Page, name: string, buffer: Buffer, mimeType = 'image/png') {
  await page.getByTestId('replace-input').setInputFiles({ name, mimeType, buffer });
}

export async function expectAppState(page: Page, state: string) {
  await expect(page.getByTestId('app')).toHaveAttribute('data-app-state', state);
}

/** Current editor view transform as exposed on the canvas element. */
export async function getView(page: Page) {
  const canvas = page.getByTestId('editor-canvas');
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  const scale = Number(await canvas.getAttribute('data-scale'));
  const offsetX = Number(await canvas.getAttribute('data-offset-x'));
  const offsetY = Number(await canvas.getAttribute('data-offset-y'));
  return { box, scale, offsetX, offsetY };
}

/** Page (client) coordinates for an image-space point. */
export async function imageToClient(page: Page, p: { x: number; y: number }) {
  const v = await getView(page);
  return { x: v.box.x + v.offsetX + p.x * v.scale, y: v.box.y + v.offsetY + p.y * v.scale };
}

type View = Awaited<ReturnType<typeof getView>>;

/**
 * Expected canonical rect for a drag between two client points, using the
 * view transform in effect during the drag (mirrors app normalisation).
 */
export function expectedRectForDrag(v: View, a: { x: number; y: number }, b: { x: number; y: number }, imgW: number, imgH: number): Box {
  const toImg = (p: { x: number; y: number }) => ({ x: (p.x - v.box.x - v.offsetX) / v.scale, y: (p.y - v.box.y - v.offsetY) / v.scale });
  const pa = toImg(a);
  const pb = toImg(b);
  const clamp = (n: number, max: number) => Math.min(Math.max(n, 0), max);
  const x0 = Math.floor(clamp(Math.min(pa.x, pb.x), imgW));
  const y0 = Math.floor(clamp(Math.min(pa.y, pb.y), imgH));
  const x1 = Math.ceil(clamp(Math.max(pa.x, pb.x), imgW));
  const y1 = Math.ceil(clamp(Math.max(pa.y, pb.y), imgH));
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** Drag with the mouse between two image-space points. Returns the client points used. */
export async function dragImage(page: Page, from: { x: number; y: number }, to: { x: number; y: number }) {
  const view = await getView(page);
  const toClient = (p: { x: number; y: number }) => ({ x: view.box.x + view.offsetX + p.x * view.scale, y: view.box.y + view.offsetY + p.y * view.scale });
  const a = toClient(from);
  const b = toClient(to);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move((a.x + b.x) / 2, (a.y + b.y) / 2, { steps: 3 });
  await page.mouse.move(b.x, b.y, { steps: 3 });
  await page.mouse.up();
  return { a, b, view };
}

export async function regionRects(page: Page): Promise<{ category: string; selected: boolean; rect: Box }[]> {
  return page.getByTestId('finding').evaluateAll((els) =>
    els.map((el) => {
      const [x, y, width, height] = (el.getAttribute('data-rect') ?? '').split(',').map(Number);
      return { category: el.getAttribute('data-category')!, selected: el.getAttribute('data-selected') === 'true', rect: { x, y, width, height } };
    }),
  );
}

export async function downloadPng(page: Page, trigger: () => Promise<void>) {
  const [download] = await Promise.all([page.waitForEvent('download'), trigger()]);
  const path = await download.path();
  return { name: download.suggestedFilename(), buffer: await readFile(path!) };
}

/**
 * Decode both PNGs in the browser and compare every pixel:
 * - inside `covered` rects: must be exactly the opaque cover colour;
 * - everywhere else: must equal the original.
 */
export async function comparePixels(page: Page, original: Buffer, exported: Buffer, covered: Box[], color: [number, number, number] = [0, 0, 0]) {
  return page.evaluate(
    async ({ o, e, covered, color }) => {
      const decode = async (b64: string) => {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
        const c = document.createElement('canvas');
        c.width = bmp.width;
        c.height = bmp.height;
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(bmp, 0, 0);
        return { w: bmp.width, h: bmp.height, data: ctx.getImageData(0, 0, bmp.width, bmp.height).data };
      };
      const a = await decode(o);
      const b = await decode(e);
      let insideBad = 0;
      let outsideBad = 0;
      let inside = 0;
      for (let y = 0; y < a.h; y++) {
        for (let x = 0; x < a.w; x++) {
          const i = (y * a.w + x) * 4;
          const inRect = covered.some((r) => x >= r.x && x < r.x + r.width && y >= r.y && y < r.y + r.height);
          if (inRect) {
            inside++;
            if (b.data[i] !== color[0] || b.data[i + 1] !== color[1] || b.data[i + 2] !== color[2] || b.data[i + 3] !== 255) insideBad++;
          } else if (
            a.data[i] !== b.data[i] ||
            a.data[i + 1] !== b.data[i + 1] ||
            a.data[i + 2] !== b.data[i + 2] ||
            a.data[i + 3] !== b.data[i + 3]
          ) {
            outsideBad++;
          }
        }
      }
      return { originalSize: [a.w, a.h], exportedSize: [b.w, b.h], inside, insideBad, outsideBad };
    },
    { o: original.toString('base64'), e: exported.toString('base64'), covered, color },
  );
}

/** Record every request so tests can assert nothing leaves the origin. */
export function recordRequests(page: Page) {
  const requests: Request[] = [];
  page.on('request', (r) => requests.push(r));
  return requests;
}

export function assertNoDataLeaves(requests: Request[], origin: string) {
  for (const r of requests) {
    const url = r.url();
    if (url.startsWith('blob:') || url.startsWith('data:')) continue;
    expect(new URL(url).origin, `unexpected request to ${url}`).toBe(origin);
    expect(r.method(), `unexpected ${r.method()} to ${url}`).toBe('GET');
    expect(r.postDataBuffer(), `request body sent to ${url}`).toBeNull();
  }
}
