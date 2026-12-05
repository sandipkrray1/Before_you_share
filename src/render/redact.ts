import type { Region } from '../editor/regions';

export type DrawableSource = CanvasImageSource & { width: number; height: number };

/**
 * Render the cleaned image: a fresh canvas at canonical dimensions with the
 * original drawn first and opaque rectangles painted over every selected
 * region. Because the result is a flattened bitmap, covered pixels are
 * replaced — not hidden behind an overlay. Used for both preview and export.
 */
export function renderRedacted(
  source: DrawableSource,
  width: number,
  height: number,
  regions: readonly Region[],
  coverColor: string,
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { alpha: true });
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(source, 0, 0, width, height);
  paintCovers(ctx, regions, coverColor);
  return canvas;
}

export function paintCovers(ctx: CanvasRenderingContext2D, regions: readonly Region[], coverColor: string): void {
  ctx.save();
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = opaque(coverColor);
  for (const r of regions) {
    if (!r.selected) continue;
    // Region rects are integer-aligned (see normalizeRegionRect), so this
    // fills whole pixels without anti-aliased edges.
    ctx.fillRect(r.rect.x, r.rect.y, r.rect.width, r.rect.height);
  }
  ctx.restore();
}

/** Force a colour to be fully opaque (#rrggbb). Falls back to black. */
export function opaque(color: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(color) ? color : '#000000';
}

/**
 * Encode a canvas as PNG. A canvas-encoded PNG contains only pixel data —
 * no EXIF or other metadata from the source file is carried over.
 */
export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('PNG encoding failed.'))), 'image/png');
  });
}

/** Release a canvas's backing memory promptly. */
export function releaseCanvas(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

const pendingDownloadUrls = new Set<string>();

export function triggerDownload(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  pendingDownloadUrls.add(url);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Give the browser time to start the download before revoking.
  setTimeout(() => {
    URL.revokeObjectURL(url);
    pendingDownloadUrls.delete(url);
  }, 10_000);
}

/** Revoke any download URLs still held (called when the image is cleared). */
export function revokePendingDownloads(): void {
  for (const url of pendingDownloadUrls) URL.revokeObjectURL(url);
  pendingDownloadUrls.clear();
}
