/**
 * Selection geometry and coordinate conversion.
 *
 * Coordinate systems:
 * - Image space (canonical): pixels of the decoded, orientation-corrected
 *   image. All regions are stored here. Export uses this space 1:1.
 * - View space: CSS pixels relative to the top-left of the editor canvas
 *   element. `view = image * scale + offset`.
 * - Canvas backing store: view space × devicePixelRatio. Only the renderer
 *   deals with this; pointer handling works in CSS pixels, so DPR never
 *   affects stored coordinates.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewTransform {
  /** CSS pixels per image pixel (display scaling × zoom). */
  scale: number;
  /** Position of the image origin in CSS pixels, relative to the canvas. */
  offsetX: number;
  offsetY: number;
}

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';

export const MIN_ZOOM = 0.02;
export const MAX_ZOOM = 16;
/** Rectangles smaller than this (in image pixels, either side) are ignored. */
export const MIN_REGION_SIZE = 3;
/** Drags shorter than this (in CSS pixels) are treated as clicks. */
export const MIN_DRAG_DISTANCE = 4;

/** Client (page) coordinates → canvas-relative CSS pixels. */
export function clientToView(clientX: number, clientY: number, canvasBounds: { left: number; top: number }): Point {
  return { x: clientX - canvasBounds.left, y: clientY - canvasBounds.top };
}

export function viewToImage(p: Point, view: ViewTransform): Point {
  return { x: (p.x - view.offsetX) / view.scale, y: (p.y - view.offsetY) / view.scale };
}

export function imageToView(p: Point, view: ViewTransform): Point {
  return { x: p.x * view.scale + view.offsetX, y: p.y * view.scale + view.offsetY };
}

export function rectToView(r: Rect, view: ViewTransform): Rect {
  return {
    x: r.x * view.scale + view.offsetX,
    y: r.y * view.scale + view.offsetY,
    width: r.width * view.scale,
    height: r.height * view.scale,
  };
}

/** Rectangle spanning two arbitrary corner points (any drag direction). */
export function rectFromPoints(a: Point, b: Point): Rect {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return { x, y, width: Math.abs(a.x - b.x), height: Math.abs(a.y - b.y) };
}

/** Intersect a rectangle with the image bounds. May return zero size. */
export function clampRect(r: Rect, imageWidth: number, imageHeight: number): Rect {
  const x0 = Math.min(Math.max(r.x, 0), imageWidth);
  const y0 = Math.min(Math.max(r.y, 0), imageHeight);
  const x1 = Math.min(Math.max(r.x + r.width, 0), imageWidth);
  const y1 = Math.min(Math.max(r.y + r.height, 0), imageHeight);
  return { x: x0, y: y0, width: Math.max(0, x1 - x0), height: Math.max(0, y1 - y0) };
}

/** Snap outward to whole pixels so partially covered edge pixels are fully covered. */
export function snapRectOutward(r: Rect): Rect {
  const x0 = Math.floor(r.x);
  const y0 = Math.floor(r.y);
  const x1 = Math.ceil(r.x + r.width);
  const y1 = Math.ceil(r.y + r.height);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** Clamp to bounds and snap outward to integer pixels. */
export function normalizeRegionRect(r: Rect, imageWidth: number, imageHeight: number): Rect {
  return clampRect(snapRectOutward(clampRect(r, imageWidth, imageHeight)), imageWidth, imageHeight);
}

export function isRectTooSmall(r: Rect, min = MIN_REGION_SIZE): boolean {
  return !(r.width >= min && r.height >= min);
}

/** Translate a rectangle, keeping it fully inside the image (no shrinking). */
export function moveRect(r: Rect, dx: number, dy: number, imageWidth: number, imageHeight: number): Rect {
  const x = Math.min(Math.max(r.x + dx, 0), Math.max(0, imageWidth - r.width));
  const y = Math.min(Math.max(r.y + dy, 0), Math.max(0, imageHeight - r.height));
  return { ...r, x, y };
}

/**
 * Resize by dragging a handle to an image-space point. The opposite edge stays
 * fixed; the result is clamped to the image and never smaller than `min`.
 */
export function resizeRect(
  r: Rect,
  handle: Handle,
  to: Point,
  imageWidth: number,
  imageHeight: number,
  min = MIN_REGION_SIZE,
): Rect {
  let x0 = r.x;
  let y0 = r.y;
  let x1 = r.x + r.width;
  let y1 = r.y + r.height;
  const px = Math.min(Math.max(to.x, 0), imageWidth);
  const py = Math.min(Math.max(to.y, 0), imageHeight);
  if (handle.includes('w')) x0 = Math.min(px, x1 - min);
  if (handle.includes('e')) x1 = Math.max(px, x0 + min);
  if (handle.includes('n')) y0 = Math.min(py, y1 - min);
  if (handle.includes('s')) y1 = Math.max(py, y0 + min);
  return clampRect({ x: x0, y: y0, width: x1 - x0, height: y1 - y0 }, imageWidth, imageHeight);
}

export function handlePositions(r: Rect): Record<Handle, Point> {
  const cx = r.x + r.width / 2;
  const cy = r.y + r.height / 2;
  const x1 = r.x + r.width;
  const y1 = r.y + r.height;
  return {
    nw: { x: r.x, y: r.y },
    n: { x: cx, y: r.y },
    ne: { x: x1, y: r.y },
    e: { x: x1, y: cy },
    se: { x: x1, y: y1 },
    s: { x: cx, y: y1 },
    sw: { x: r.x, y: y1 },
    w: { x: r.x, y: cy },
  };
}

/** Which resize handle (if any) is under a view-space point. */
export function hitTestHandle(r: Rect, viewPoint: Point, view: ViewTransform, radiusPx: number): Handle | null {
  const positions = handlePositions(rectToView(r, view));
  let best: Handle | null = null;
  let bestDist = Infinity;
  for (const [handle, p] of Object.entries(positions) as [Handle, Point][]) {
    const d = Math.max(Math.abs(p.x - viewPoint.x), Math.abs(p.y - viewPoint.y));
    if (d <= radiusPx && d < bestDist) {
      best = handle;
      bestDist = d;
    }
  }
  return best;
}

export function pointInRect(p: Point, r: Rect): boolean {
  return p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
}

export function rectArea(r: Rect): number {
  return Math.max(0, r.width) * Math.max(0, r.height);
}

export function intersectRect(a: Rect, b: Rect): Rect | null {
  const x0 = Math.max(a.x, b.x);
  const y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.width, b.x + b.width);
  const y1 = Math.min(a.y + a.height, b.y + b.height);
  if (x1 <= x0 || y1 <= y0) return null;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

export function unionRect(a: Rect, b: Rect): Rect {
  const x0 = Math.min(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const x1 = Math.max(a.x + a.width, b.x + b.width);
  const y1 = Math.max(a.y + a.height, b.y + b.height);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** Intersection over union, 0..1. */
export function rectIoU(a: Rect, b: Rect): number {
  const i = intersectRect(a, b);
  if (!i) return 0;
  const inter = rectArea(i);
  return inter / (rectArea(a) + rectArea(b) - inter);
}

/** Fraction of the smaller rectangle covered by the overlap, 0..1. */
export function overlapOfSmaller(a: Rect, b: Rect): number {
  const i = intersectRect(a, b);
  if (!i) return 0;
  return rectArea(i) / Math.min(rectArea(a), rectArea(b));
}

export function padRect(r: Rect, pad: number): Rect {
  return { x: r.x - pad, y: r.y - pad, width: r.width + pad * 2, height: r.height + pad * 2 };
}

/** View that fits the whole image inside the viewport, centred. */
export function fitView(
  imageWidth: number,
  imageHeight: number,
  viewportWidth: number,
  viewportHeight: number,
  margin = 16,
): ViewTransform {
  const availW = Math.max(1, viewportWidth - margin * 2);
  const availH = Math.max(1, viewportHeight - margin * 2);
  const scale = clampZoom(Math.min(availW / imageWidth, availH / imageHeight));
  return {
    scale,
    offsetX: (viewportWidth - imageWidth * scale) / 2,
    offsetY: (viewportHeight - imageHeight * scale) / 2,
  };
}

export function clampZoom(scale: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, scale));
}

/** Zoom by `factor`, keeping the image point under `anchor` (view space) fixed. */
export function zoomAt(view: ViewTransform, factor: number, anchor: Point): ViewTransform {
  const scale = clampZoom(view.scale * factor);
  const imagePoint = viewToImage(anchor, view);
  return {
    scale,
    offsetX: anchor.x - imagePoint.x * scale,
    offsetY: anchor.y - imagePoint.y * scale,
  };
}

/**
 * View that brings `rect` (image coordinates) fully on screen, or null when it
 * is already visible. Keeps the current zoom unless the rect would not fit,
 * in which case it zooms out just enough. The rect ends up centred.
 */
export function revealRect(
  view: ViewTransform,
  rect: Rect,
  viewportWidth: number,
  viewportHeight: number,
  margin = 24,
): ViewTransform | null {
  if (viewportWidth <= 0 || viewportHeight <= 0) return null;
  const m = Math.min(margin, viewportWidth / 4, viewportHeight / 4);
  const v = rectToView(rect, view);
  const visible = v.x >= m && v.y >= m && v.x + v.width <= viewportWidth - m && v.y + v.height <= viewportHeight - m;
  if (visible) return null;
  const maxW = viewportWidth - 2 * m;
  const maxH = viewportHeight - 2 * m;
  let scale = view.scale;
  if (rect.width * scale > maxW || rect.height * scale > maxH) {
    scale = clampZoom(Math.min(maxW / Math.max(rect.width, 1), maxH / Math.max(rect.height, 1)));
  }
  const cx = rect.x + rect.width / 2;
  const cy = rect.y + rect.height / 2;
  return { scale, offsetX: viewportWidth / 2 - cx * scale, offsetY: viewportHeight / 2 - cy * scale };
}
