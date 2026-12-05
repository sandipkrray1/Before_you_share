import { describe, expect, it } from 'vitest';
import {
  clampRect,
  clientToView,
  fitView,
  hitTestHandle,
  imageToView,
  isRectTooSmall,
  moveRect,
  normalizeRegionRect,
  rectFromPoints,
  rectIoU,
  resizeRect,
  viewToImage,
  zoomAt,
} from '../../src/editor/geometry';

describe('coordinate conversion', () => {
  it('converts client → view → image through canvas offset, scale and pan', () => {
    const bounds = { left: 100, top: 50 };
    const view = { scale: 0.5, offsetX: 20, offsetY: 10 };
    const v = clientToView(220, 160, bounds); // (120, 110) in CSS px
    expect(v).toEqual({ x: 120, y: 110 });
    expect(viewToImage(v, view)).toEqual({ x: 200, y: 200 });
  });

  it('image → view is the inverse of view → image', () => {
    const view = { scale: 2.75, offsetX: -312.5, offsetY: 47 };
    const p = { x: 123.25, y: 987.5 };
    const back = viewToImage(imageToView(p, view), view);
    expect(back.x).toBeCloseTo(p.x, 9);
    expect(back.y).toBeCloseTo(p.y, 9);
  });

  it('zoomAt keeps the anchor point fixed', () => {
    const view = { scale: 1, offsetX: 10, offsetY: 20 };
    const anchor = { x: 300, y: 200 };
    const before = viewToImage(anchor, view);
    const z = zoomAt(view, 2, anchor);
    expect(z.scale).toBe(2);
    const after = viewToImage(anchor, z);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('fitView centres the image inside the viewport', () => {
    const v = fitView(2000, 1000, 1032, 1032, 16);
    expect(v.scale).toBeCloseTo(0.5);
    expect(v.offsetX).toBeCloseTo(16);
    expect(v.offsetY).toBeCloseTo((1032 - 500) / 2);
  });
});

describe('rectangles', () => {
  it('rectFromPoints handles any drag direction', () => {
    expect(rectFromPoints({ x: 50, y: 40 }, { x: 10, y: 20 })).toEqual({ x: 10, y: 20, width: 40, height: 20 });
  });

  it('clamps to image bounds', () => {
    expect(clampRect({ x: -10, y: -5, width: 50, height: 30 }, 100, 100)).toEqual({ x: 0, y: 0, width: 40, height: 25 });
    expect(clampRect({ x: 90, y: 90, width: 50, height: 50 }, 100, 100)).toEqual({ x: 90, y: 90, width: 10, height: 10 });
    expect(clampRect({ x: 200, y: 200, width: 5, height: 5 }, 100, 100).width).toBe(0);
  });

  it('normalizeRegionRect snaps outward to whole pixels and stays in bounds', () => {
    expect(normalizeRegionRect({ x: 10.4, y: 5.6, width: 10.2, height: 3 }, 100, 100)).toEqual({ x: 10, y: 5, width: 11, height: 4 });
    expect(normalizeRegionRect({ x: 98.5, y: 0, width: 5, height: 5 }, 100, 100)).toEqual({ x: 98, y: 0, width: 2, height: 5 });
  });

  it('ignores tiny rectangles', () => {
    expect(isRectTooSmall({ x: 0, y: 0, width: 0, height: 0 })).toBe(true);
    expect(isRectTooSmall({ x: 0, y: 0, width: 2, height: 40 })).toBe(true);
    expect(isRectTooSmall({ x: 0, y: 0, width: 3, height: 3 })).toBe(false);
  });

  it('moveRect keeps the rectangle inside without shrinking', () => {
    expect(moveRect({ x: 10, y: 10, width: 20, height: 20 }, 100, -50, 100, 100)).toEqual({ x: 80, y: 0, width: 20, height: 20 });
  });

  it('resizeRect keeps the opposite edge fixed and enforces a minimum', () => {
    const r = { x: 10, y: 10, width: 20, height: 20 };
    expect(resizeRect(r, 'se', { x: 50, y: 60 }, 100, 100)).toEqual({ x: 10, y: 10, width: 40, height: 50 });
    expect(resizeRect(r, 'nw', { x: 200, y: 200 }, 100, 100)).toEqual({ x: 27, y: 27, width: 3, height: 3 });
    expect(resizeRect(r, 'e', { x: 500, y: 0 }, 100, 100)).toEqual({ x: 10, y: 10, width: 90, height: 20 });
  });

  it('hitTestHandle finds handles in view space', () => {
    const view = { scale: 2, offsetX: 0, offsetY: 0 };
    const r = { x: 10, y: 10, width: 20, height: 20 }; // view: 20..60
    expect(hitTestHandle(r, { x: 61, y: 59 }, view, 6)).toBe('se');
    expect(hitTestHandle(r, { x: 40, y: 20 }, view, 6)).toBe('n');
    expect(hitTestHandle(r, { x: 40, y: 40 }, view, 6)).toBe(null);
  });

  it('rectIoU', () => {
    expect(rectIoU({ x: 0, y: 0, width: 10, height: 10 }, { x: 0, y: 0, width: 10, height: 10 })).toBe(1);
    expect(rectIoU({ x: 0, y: 0, width: 10, height: 10 }, { x: 5, y: 0, width: 10, height: 10 })).toBeCloseTo(50 / 150);
    expect(rectIoU({ x: 0, y: 0, width: 10, height: 10 }, { x: 20, y: 0, width: 10, height: 10 })).toBe(0);
  });
});
