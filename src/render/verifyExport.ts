import type { Region } from '../editor/regions';

/**
 * Decode the exported PNG and check it rather than assuming it is correct:
 * dimensions must match the canonical image and sampled pixels inside every
 * selected region must be the opaque cover colour.
 */
export async function verifyExportedPng(
  blob: Blob,
  width: number,
  height: number,
  regions: readonly Region[],
  coverColor: string,
): Promise<{ ok: true } | { ok: false; reason: string }> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob);
  } catch {
    return { ok: false, reason: 'The exported image could not be decoded.' };
  }
  try {
    if (bitmap.width !== width || bitmap.height !== height) {
      return { ok: false, reason: 'The exported image has unexpected dimensions.' };
    }
    const selected = regions.filter((r) => r.selected && r.rect.width > 0 && r.rect.height > 0);
    if (selected.length === 0) return { ok: true };
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return { ok: false, reason: 'Canvas is unavailable for verification.' };
    const [er, eg, eb] = hexToRgb(coverColor);
    for (const r of selected) {
      const { x, y, width: rw, height: rh } = r.rect;
      const samples = [
        [x, y],
        [x + rw - 1, y],
        [x, y + rh - 1],
        [x + rw - 1, y + rh - 1],
        [x + Math.floor(rw / 2), y + Math.floor(rh / 2)],
      ];
      for (const [sx, sy] of samples) {
        ctx.clearRect(0, 0, 1, 1);
        ctx.drawImage(bitmap, sx, sy, 1, 1, 0, 0, 1, 1);
        const [pr, pg, pb, pa] = ctx.getImageData(0, 0, 1, 1).data;
        if (pa !== 255 || pr !== er || pg !== eg || pb !== eb) {
          return { ok: false, reason: 'A covered area was not fully replaced in the exported image.' };
        }
      }
    }
    canvas.width = 0;
    canvas.height = 0;
    return { ok: true };
  } finally {
    bitmap.close();
  }
}

export function hexToRgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return [0, 0, 0];
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}
