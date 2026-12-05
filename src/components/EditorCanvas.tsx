import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState, type Ref } from 'react';
import {
  MIN_DRAG_DISTANCE,
  clientToView,
  fitView,
  handlePositions,
  hitTestHandle,
  isRectTooSmall,
  moveRect,
  pointInRect,
  rectFromPoints,
  rectToView,
  resizeRect,
  revealRect,
  viewToImage,
  zoomAt,
  clampRect,
  type Handle,
  type Point,
  type Rect,
  type ViewTransform,
} from '../editor/geometry';
import { CATEGORY_LABELS, type Region } from '../editor/regions';
import type { LoadedImage } from '../image/loadImage';
import type { EditorAction } from '../state/editorStore';

export type Tool = 'select' | 'draw' | 'pan';

export interface EditorCanvasHandle {
  zoomBy(factor: number): void;
  fit(): void;
  /** Pan (and zoom out if needed) so the given image-space rect is visible. */
  reveal(rect: Rect): void;
  cancelInteraction(): boolean;
}

interface Props {
  image: LoadedImage;
  regions: Region[];
  focusedId: string | null;
  tool: Tool;
  coverColor: string;
  disabled: boolean;
  dispatch: (a: EditorAction) => void;
  onZoomChange: (scale: number) => void;
  handleRef: Ref<EditorCanvasHandle>;
}

type Gesture =
  | { kind: 'draw'; pointerId: number; startView: Point; start: Point; current: Point }
  | { kind: 'move'; pointerId: number; id: string; startImage: Point; original: Rect; rect: Rect; moved: boolean }
  | { kind: 'resize'; pointerId: number; id: string; handle: Handle; original: Rect; rect: Rect }
  | { kind: 'pan'; pointerId: number; startClient: Point; startView: ViewTransform }
  | { kind: 'pinch'; startDistance: number; startMid: Point; startView: ViewTransform };

const HANDLE_RADIUS = 10; // CSS px hit radius (touch-friendly)
const HANDLE_DRAW_SIZE = 9;

const CURSOR_FOR_HANDLE: Record<Handle, string> = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
};

export function EditorCanvas({
  image,
  regions,
  focusedId,
  tool,
  coverColor,
  disabled,
  dispatch,
  onZoomChange,
  handleRef,
}: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [view, setView] = useState<ViewTransform>({ scale: 1, offsetX: 0, offsetY: 0 });
  const autoFit = useRef(true);
  const gesture = useRef<Gesture | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number; type: string }>());
  const [, forceRender] = useState(0);
  const [cursor, setCursor] = useState('default');
  const rerender = useCallback(() => forceRender((n) => n + 1), []);

  // Observe the container size.
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver((entries) => {
      const r = entries[0].contentRect;
      setSize({ width: Math.floor(r.width), height: Math.floor(r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Fit when a new image arrives or the container resizes (until the user zooms/pans).
  useLayoutEffect(() => {
    autoFit.current = true;
  }, [image]);
  useLayoutEffect(() => {
    if (size.width === 0 || size.height === 0) return;
    if (autoFit.current) setView(fitView(image.width, image.height, size.width, size.height));
  }, [image, size]);

  useEffect(() => onZoomChange(view.scale), [view.scale, onZoomChange]);

  const updateView = useCallback((v: ViewTransform) => {
    autoFit.current = false;
    setView(v);
  }, []);

  const cancelInteraction = useCallback((): boolean => {
    const g = gesture.current;
    if (!g) return false;
    gesture.current = null;
    const canvas = canvasRef.current;
    if (canvas && 'pointerId' in g) {
      try {
        canvas.releasePointerCapture(g.pointerId);
      } catch {
        /* not captured */
      }
    }
    if (g.kind === 'pan' || g.kind === 'pinch') setView(g.startView);
    rerender();
    return true;
  }, [rerender]);

  useImperativeHandle(
    handleRef,
    () => ({
      zoomBy(factor: number) {
        updateView(zoomAt(view, factor, { x: size.width / 2, y: size.height / 2 }));
      },
      fit() {
        autoFit.current = true;
        setView(fitView(image.width, image.height, size.width, size.height));
      },
      reveal(rect: Rect) {
        const next = revealRect(view, rect, size.width, size.height);
        if (next) updateView(next);
      },
      cancelInteraction,
    }),
    [view, size, image, updateView, cancelInteraction],
  );

  // Cancel any in-progress gesture when the editor becomes disabled or the tool changes.
  useEffect(() => {
    if (disabled) cancelInteraction();
  }, [disabled, cancelInteraction]);
  useEffect(() => {
    cancelInteraction();
  }, [tool, cancelInteraction]);

  // ---- Rendering -------------------------------------------------------
  const g = gesture.current;
  const displayRegions = regions.map((r) => {
    if (g && (g.kind === 'move' || g.kind === 'resize') && g.id === r.id) return { ...r, rect: g.rect };
    return r;
  });
  const draft = g && g.kind === 'draw' ? clampRect(rectFromPoints(g.start, g.current), image.width, image.height) : null;

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width === 0) return;
    const dpr = window.devicePixelRatio || 1;
    const bw = Math.round(size.width * dpr);
    const bh = Math.round(size.height * dpr);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, bw, bh);

    // Image in image space.
    ctx.setTransform(dpr * view.scale, 0, 0, dpr * view.scale, dpr * view.offsetX, dpr * view.offsetY);
    ctx.imageSmoothingEnabled = view.scale < 2;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(image.bitmap, 0, 0, image.width, image.height);

    // Overlays in CSS-pixel space for crisp lines.
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const r of displayRegions) drawRegion(ctx, r, rectToView(r.rect, view), r.id === focusedId, coverColor);
    if (draft) {
      const v = rectToView(draft, view);
      ctx.save();
      ctx.fillStyle = withAlpha(coverColor, 0.45);
      ctx.fillRect(v.x, v.y, v.width, v.height);
      ctx.setLineDash([6, 4]);
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#ffffff';
      ctx.strokeRect(v.x, v.y, v.width, v.height);
      ctx.lineDashOffset = 5;
      ctx.strokeStyle = '#1d4ed8';
      ctx.strokeRect(v.x, v.y, v.width, v.height);
      ctx.restore();
    }
  });

  // ---- Pointer handling ------------------------------------------------
  const toView = (e: { clientX: number; clientY: number }): Point => {
    const rect = canvasRef.current!.getBoundingClientRect();
    return clientToView(e.clientX, e.clientY, rect);
  };

  const topRegionAt = (p: Point): Region | null => {
    const imgP = viewToImage(p, view);
    const tolerance = 4 / view.scale;
    for (let i = displayRegions.length - 1; i >= 0; i--) {
      const r = displayRegions[i];
      const padded = { x: r.rect.x - tolerance, y: r.rect.y - tolerance, width: r.rect.width + 2 * tolerance, height: r.rect.height + 2 * tolerance };
      if (pointInRect(imgP, padded)) return r;
    }
    return null;
  };

  const focusedRegion = displayRegions.find((r) => r.id === focusedId) ?? null;

  const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (disabled) return;
    if (e.pointerType === 'mouse' && e.button !== 0 && e.button !== 1) return;
    const canvas = canvasRef.current!;
    canvas.focus({ preventScroll: true });
    const p = toView(e);
    pointers.current.set(e.pointerId, { ...p, type: e.pointerType });

    // Two touch points → pinch zoom/pan, cancelling any single-finger gesture.
    if (pointers.current.size === 2) {
      const pts = [...pointers.current.values()];
      if (pts.every((pt) => pt.type === 'touch')) {
        if (gesture.current && gesture.current.kind !== 'pinch') cancelInteraction();
        gesture.current = {
          kind: 'pinch',
          startDistance: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
          startMid: { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 },
          startView: view,
        };
      }
      return;
    }
    if (gesture.current) return; // ignore extra pointers

    e.preventDefault();
    const startPan = tool === 'pan' || e.button === 1;
    if (startPan) {
      gesture.current = { kind: 'pan', pointerId: e.pointerId, startClient: { x: e.clientX, y: e.clientY }, startView: view };
    } else {
      // A handle of the focused region always resizes (in select and draw modes).
      const handle = focusedRegion ? hitTestHandle(focusedRegion.rect, p, view, HANDLE_RADIUS) : null;
      if (focusedRegion && handle) {
        gesture.current = { kind: 'resize', pointerId: e.pointerId, id: focusedRegion.id, handle, original: focusedRegion.rect, rect: focusedRegion.rect };
      } else if (tool === 'select') {
        const hit = topRegionAt(p);
        if (hit) {
          dispatch({ type: 'focus', id: hit.id });
          gesture.current = { kind: 'move', pointerId: e.pointerId, id: hit.id, startImage: viewToImage(p, view), original: hit.rect, rect: hit.rect, moved: false };
        } else {
          dispatch({ type: 'focus', id: null });
        }
      } else if (tool === 'draw') {
        const start = viewToImage(p, view);
        gesture.current = { kind: 'draw', pointerId: e.pointerId, startView: p, start, current: start };
      }
    }
    if (gesture.current) {
      try {
        canvas.setPointerCapture(e.pointerId);
      } catch {
        /* pointer already released */
      }
      rerender();
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const p = toView(e);
    if (pointers.current.has(e.pointerId)) pointers.current.set(e.pointerId, { ...p, type: e.pointerType });
    const gs = gesture.current;
    if (!gs) {
      updateHoverCursor(p);
      return;
    }
    if (gs.kind === 'pinch') {
      const pts = [...pointers.current.values()];
      if (pts.length < 2) return;
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
      const mid = { x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2 };
      const zoomed = zoomAt(gs.startView, dist / gs.startDistance, gs.startMid);
      updateView({ ...zoomed, offsetX: zoomed.offsetX + (mid.x - gs.startMid.x), offsetY: zoomed.offsetY + (mid.y - gs.startMid.y) });
      return;
    }
    if (e.pointerId !== gs.pointerId) return;
    const imgP = viewToImage(p, view);
    switch (gs.kind) {
      case 'pan':
        updateView({
          ...gs.startView,
          offsetX: gs.startView.offsetX + (e.clientX - gs.startClient.x),
          offsetY: gs.startView.offsetY + (e.clientY - gs.startClient.y),
        });
        return;
      case 'draw':
        gs.current = imgP;
        break;
      case 'move': {
        const dx = imgP.x - gs.startImage.x;
        const dy = imgP.y - gs.startImage.y;
        if (!gs.moved && Math.hypot(dx * view.scale, dy * view.scale) < MIN_DRAG_DISTANCE) return;
        gs.moved = true;
        gs.rect = moveRect(gs.original, dx, dy, image.width, image.height);
        break;
      }
      case 'resize':
        gs.rect = resizeRect(gs.original, gs.handle, imgP, image.width, image.height);
        break;
    }
    rerender();
  };

  const endPointer = (e: React.PointerEvent<HTMLCanvasElement>, cancelled: boolean) => {
    pointers.current.delete(e.pointerId);
    const gs = gesture.current;
    if (!gs) return;
    if (gs.kind === 'pinch') {
      if (pointers.current.size < 2) gesture.current = null;
      return;
    }
    if (e.pointerId !== gs.pointerId) return;
    gesture.current = null;
    if (cancelled) {
      if (gs.kind === 'pan') setView(gs.startView);
      rerender();
      return;
    }
    switch (gs.kind) {
      case 'draw': {
        const end = toView(e);
        const dragged = Math.hypot(end.x - gs.startView.x, end.y - gs.startView.y) >= MIN_DRAG_DISTANCE;
        const rect = clampRect(rectFromPoints(gs.start, viewToImage(end, view)), image.width, image.height);
        if (dragged && !isRectTooSmall(rect)) dispatch({ type: 'addManual', rect });
        break;
      }
      case 'move':
        if (gs.moved) dispatch({ type: 'updateRect', id: gs.id, rect: gs.rect });
        break;
      case 'resize':
        dispatch({ type: 'updateRect', id: gs.id, rect: gs.rect });
        break;
      case 'pan':
        break;
    }
    rerender();
  };

  const updateHoverCursor = (p: Point) => {
    if (disabled) return setCursor('default');
    if (tool === 'pan') return setCursor('grab');
    const handle = focusedRegion ? hitTestHandle(focusedRegion.rect, p, view, HANDLE_RADIUS) : null;
    if (handle) return setCursor(CURSOR_FOR_HANDLE[handle]);
    if (tool === 'draw') return setCursor('crosshair');
    setCursor(topRegionAt(p) ? 'move' : 'default');
  };

  const onWheel = useCallback(
    (e: WheelEvent) => {
      if (disabled) return;
      e.preventDefault();
      const rect = canvasRef.current!.getBoundingClientRect();
      const anchor = clientToView(e.clientX, e.clientY, rect);
      if (e.ctrlKey || e.metaKey) {
        updateView(zoomAt(view, Math.exp(-e.deltaY * 0.0025), anchor));
      } else {
        updateView({ ...view, offsetX: view.offsetX - e.deltaX, offsetY: view.offsetY - e.deltaY });
      }
    },
    [disabled, view, updateView],
  );

  // React's onWheel is passive; attach a non-passive listener so we can preventDefault.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => canvas.removeEventListener('wheel', onWheel);
  }, [onWheel]);

  const selectedCount = regions.filter((r) => r.selected).length;
  const activeCursor =
    g?.kind === 'pan' ? 'grabbing' : g?.kind === 'draw' ? 'crosshair' : g?.kind === 'resize' ? CURSOR_FOR_HANDLE[g.handle] : g?.kind === 'move' ? 'move' : cursor;

  return (
    <div ref={containerRef} className="workspace" data-testid="workspace">
      <canvas
        ref={canvasRef}
        className="workspace-canvas"
        data-testid="editor-canvas"
        data-scale={view.scale}
        data-offset-x={view.offsetX}
        data-offset-y={view.offsetY}
        data-gesture={g?.kind ?? 'none'}
        tabIndex={0}
        role="img"
        aria-label={`Image editor for ${image.fileName}, ${image.width} by ${image.height} pixels. ${regions.length} area${regions.length === 1 ? '' : 's'} marked, ${selectedCount} selected for covering. Use the tool buttons to draw covers, and the list of areas to review them.`}
        style={{ width: size.width, height: size.height, cursor: activeCursor }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={(e) => endPointer(e, false)}
        onPointerCancel={(e) => endPointer(e, true)}
        onLostPointerCapture={(e) => {
          if (gesture.current && 'pointerId' in gesture.current && gesture.current.pointerId === e.pointerId) {
            endPointer(e, false);
          }
        }}
        onContextMenu={(e) => e.preventDefault()}
      />
    </div>
  );
}

function drawRegion(ctx: CanvasRenderingContext2D, region: Region, v: Rect, focused: boolean, coverColor: string) {
  ctx.save();
  if (region.selected) {
    // Selected: near-opaque cover with diagonal hatching and a solid border.
    ctx.fillStyle = withAlpha(coverColor, 0.82);
    ctx.fillRect(v.x, v.y, v.width, v.height);
    ctx.beginPath();
    ctx.rect(v.x, v.y, v.width, v.height);
    ctx.clip();
    ctx.strokeStyle = contrastOn(coverColor, 0.35);
    ctx.lineWidth = 1;
    for (let d = -v.height; d < v.width; d += 10) {
      ctx.beginPath();
      ctx.moveTo(v.x + d, v.y + v.height);
      ctx.lineTo(v.x + d + v.height, v.y);
      ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.strokeRect(v.x - 1, v.y - 1, v.width + 2, v.height + 2);
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 1;
    ctx.strokeRect(v.x - 2, v.y - 2, v.width + 4, v.height + 4);
  } else {
    // Deselected: dashed outline only; content stays visible.
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    ctx.strokeStyle = '#ffffff';
    ctx.strokeRect(v.x, v.y, v.width, v.height);
    ctx.lineDashOffset = 5.5;
    ctx.strokeStyle = '#b45309';
    ctx.strokeRect(v.x, v.y, v.width, v.height);
    ctx.setLineDash([]);
  }

  // Label tag: text + symbol so state is not conveyed by colour alone.
  const label = `${region.selected ? '■ Cover' : '□ Not covered'} · ${CATEGORY_LABELS[region.category]}`;
  ctx.font = '600 11px system-ui, sans-serif';
  const tw = ctx.measureText(label).width + 8;
  const ty = v.y - 18 >= 0 ? v.y - 18 : v.y + v.height + 2;
  ctx.fillStyle = region.selected ? '#111827' : '#fff7ed';
  ctx.fillRect(v.x, ty, tw, 16);
  ctx.strokeStyle = region.selected ? '#ffffff' : '#b45309';
  ctx.lineWidth = 1;
  ctx.strokeRect(v.x + 0.5, ty + 0.5, tw - 1, 15);
  ctx.fillStyle = region.selected ? '#ffffff' : '#7c2d12';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, v.x + 4, ty + 8.5);

  if (focused) {
    ctx.setLineDash([]);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#2563eb';
    ctx.strokeRect(v.x - 4, v.y - 4, v.width + 8, v.height + 8);
    for (const p of Object.values(handlePositions(v))) {
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = '#1d4ed8';
      ctx.lineWidth = 2;
      ctx.fillRect(p.x - HANDLE_DRAW_SIZE / 2, p.y - HANDLE_DRAW_SIZE / 2, HANDLE_DRAW_SIZE, HANDLE_DRAW_SIZE);
      ctx.strokeRect(p.x - HANDLE_DRAW_SIZE / 2, p.y - HANDLE_DRAW_SIZE / 2, HANDLE_DRAW_SIZE, HANDLE_DRAW_SIZE);
    }
  }
  ctx.restore();
}

function withAlpha(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  if (!m) return `rgba(0,0,0,${alpha})`;
  return `rgba(${parseInt(m[1], 16)},${parseInt(m[2], 16)},${parseInt(m[3], 16)},${alpha})`;
}

function contrastOn(hex: string, alpha: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex);
  const lum = m ? (0.299 * parseInt(m[1], 16) + 0.587 * parseInt(m[2], 16) + 0.114 * parseInt(m[3], 16)) / 255 : 0;
  return lum > 0.5 ? `rgba(0,0,0,${alpha})` : `rgba(255,255,255,${alpha})`;
}
