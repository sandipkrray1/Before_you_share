import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { config } from './config';
import { detectSensitiveInformation } from './detect';
import { moveRect } from './editor/geometry';
import { applyScanResults } from './editor/regions';
import { loadImageFile, type LoadedImage } from './image/loadImage';
import { ACCEPT_ATTRIBUTE, ImageValidationError, cleanedFileName } from './image/validate';
import { disposeOcrEngine, recognizeImage } from './ocr/ocrService';
import { OcrAbortedError } from './ocr/types';
import { canvasToPngBlob, releaseCanvas, renderRedacted, revokePendingDownloads, triggerDownload } from './render/redact';
import { verifyExportedPng } from './render/verifyExport';
import { editorReducer, initialEditorState, selectCanRedo, selectCanUndo } from './state/editorStore';
import { EditorCanvas, type EditorCanvasHandle, type Tool } from './components/EditorCanvas';
import { FindingsPanel } from './components/FindingsPanel';
import { HelpDialog } from './components/HelpDialog';
import { HelpMenu } from './components/HelpMenu';
import type { HelpTarget } from './help/helpContent';
import { PreviewDialog } from './components/PreviewDialog';
import { Toolbar } from './components/Toolbar';
import { UploadArea } from './components/UploadArea';

type ScanState =
  | { kind: 'idle' }
  | { kind: 'scanning'; progress: number; phase: 'loading' | 'recognizing' }
  | { kind: 'cancelled' }
  | { kind: 'failed'; message: string }
  | { kind: 'done'; count: number };

/** Explicit, observable application state (also exposed as data-app-state). */
export type AppState =
  | 'empty'
  | 'loading'
  | 'editing'
  | 'scanning'
  | 'scanCancelled'
  | 'scanFailed'
  | 'previewing'
  | 'exporting'
  | 'error';

interface Preview {
  url: string;
  blob: Blob;
}

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);

function isFormControl(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

export function App() {
  const [image, setImage] = useState<LoadedImage | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [editor, dispatch] = useReducer(editorReducer, undefined, () => initialEditorState());
  const [tool, setTool] = useState<Tool>('draw');
  const [coverColor, setCoverColor] = useState<string>(config.defaultCoverColor);
  const [scan, setScan] = useState<ScanState>({ kind: 'idle' });
  const [preview, setPreview] = useState<Preview | null>(null);
  const [exporting, setExporting] = useState(false);
  const [status, setStatus] = useState('');
  const [exportError, setExportError] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [help, setHelp] = useState<HelpTarget | null>(null);

  const session = useRef(0);
  const scanCounter = useRef(0);
  const scanAbort = useRef<AbortController | null>(null);
  const busyExport = useRef(false);
  const imageRef = useRef<LoadedImage | null>(null);
  const previewRef = useRef<Preview | null>(null);
  const canvasHandle = useRef<EditorCanvasHandle>(null);
  const replaceInput = useRef<HTMLInputElement>(null);
  const helpOpen = useRef(false);
  helpOpen.current = help !== null;

  const editorRef = useRef(editor);
  editorRef.current = editor;
  const regions = editor.history.present.regions;
  const selectedCount = regions.filter((r) => r.selected).length;

  const appState: AppState = loading
    ? 'loading'
    : !image
      ? loadError
        ? 'error'
        : 'empty'
      : exporting
        ? 'exporting'
        : preview
          ? 'previewing'
          : scan.kind === 'scanning'
            ? 'scanning'
            : scan.kind === 'cancelled'
              ? 'scanCancelled'
              : scan.kind === 'failed'
                ? 'scanFailed'
                : 'editing';

  // ---- Resource management --------------------------------------------
  const closePreview = useCallback(() => {
    if (previewRef.current) URL.revokeObjectURL(previewRef.current.url);
    previewRef.current = null;
    setPreview(null);
  }, []);

  const stopScan = useCallback(() => {
    scanAbort.current?.abort();
    scanAbort.current = null;
    scanCounter.current += 1; // invalidate any in-flight result
  }, []);

  /** Drop everything tied to the current image. */
  const releaseCurrentImage = useCallback(() => {
    stopScan();
    void disposeOcrEngine();
    closePreview();
    revokePendingDownloads();
    imageRef.current?.bitmap.close();
    imageRef.current = null;
    setImage(null);
    setScan({ kind: 'idle' });
    setExportError(null);
    dispatch({ type: 'load', imageWidth: 0, imageHeight: 0 });
  }, [stopScan, closePreview]);

  useEffect(() => () => releaseCurrentImage(), [releaseCurrentImage]);

  const loadFile = useCallback(
    async (file: File) => {
      const mySession = ++session.current;
      // Any work for the previous image must not touch the new one.
      stopScan();
      setLoading(true);
      setLoadError(null);
      setStatus(`Opening ${file.name}…`);
      try {
        const loaded = await loadImageFile(file);
        if (mySession !== session.current) {
          loaded.bitmap.close();
          return;
        }
        releaseCurrentImage();
        imageRef.current = loaded;
        setImage(loaded);
        dispatch({ type: 'load', imageWidth: loaded.width, imageHeight: loaded.height });
        setTool('draw');
        setStatus(`Opened ${loaded.fileName} (${loaded.width} × ${loaded.height} pixels).`);
      } catch (err) {
        if (mySession !== session.current) return;
        const message =
          err instanceof ImageValidationError ? err.message : 'This image could not be opened. Try another PNG or JPG file.';
        setLoadError(message);
        setStatus('');
      } finally {
        if (mySession === session.current) setLoading(false);
      }
    },
    [stopScan, releaseCurrentImage],
  );

  const clearImage = useCallback(() => {
    session.current += 1;
    releaseCurrentImage();
    setLoading(false);
    setLoadError(null);
    setStatus('Image cleared. Nothing from it is kept by this page.');
  }, [releaseCurrentImage]);

  // ---- OCR -------------------------------------------------------------
  const startScan = useCallback(async () => {
    const img = imageRef.current;
    if (!img || scanAbort.current) return; // no duplicate scans
    const controller = new AbortController();
    scanAbort.current = controller;
    const myScan = ++scanCounter.current;
    const mySession = session.current;
    const isCurrent = () => !controller.signal.aborted && myScan === scanCounter.current && mySession === session.current;
    setScan({ kind: 'scanning', progress: 0, phase: 'loading' });
    setStatus('Scanning image for email addresses, phone numbers and account numbers…');
    try {
      const ocr = await recognizeImage(
        img,
        (p) => {
          if (isCurrent()) setScan({ kind: 'scanning', progress: p.progress, phase: p.phase });
        },
        controller.signal,
      );
      if (!isCurrent()) return;
      const detections = detectSensitiveInformation(ocr);
      // Count what will actually be listed (suggestions the user removed earlier are not re-added).
      const ed = editorRef.current;
      const shown = applyScanResults(ed.history.present, detections, ed.imageWidth, ed.imageHeight).regions.filter(
        (r) => r.source === 'automatic',
      ).length;
      dispatch({ type: 'applyScan', detections });
      setScan({ kind: 'done', count: shown });
      setStatus(
        shown === 0
          ? 'Scan finished. No automatic matches found. Review the image and cover anything private manually.'
          : `Scan finished. ${shown} possible sensitive item${shown === 1 ? '' : 's'} found. Review them in the list.`,
      );
    } catch (err) {
      if (myScan !== scanCounter.current || mySession !== session.current) return;
      if (err instanceof OcrAbortedError || controller.signal.aborted) {
        setScan({ kind: 'cancelled' });
        setStatus('Scan cancelled. Your covers are unchanged.');
      } else {
        setScan({
          kind: 'failed',
          message: 'Text recognition failed. You can try again, or keep covering areas manually.',
        });
        setStatus('');
      }
    } finally {
      if (scanAbort.current === controller) scanAbort.current = null;
    }
  }, []);

  const cancelScan = useCallback(() => {
    if (!scanAbort.current) return;
    scanAbort.current.abort();
    scanAbort.current = null;
    setScan({ kind: 'cancelled' });
    setStatus('Scan cancelled. Your covers are unchanged.');
  }, []);

  // ---- Preview & export --------------------------------------------------
  const renderCleaned = useCallback(async (): Promise<Blob> => {
    const img = imageRef.current;
    if (!img) throw new Error('No image');
    const canvas = renderRedacted(img.bitmap, img.width, img.height, regions, coverColor);
    try {
      const blob = await canvasToPngBlob(canvas);
      const check = await verifyExportedPng(blob, img.width, img.height, regions, coverColor);
      if (!check.ok) throw new Error(check.reason);
      return blob;
    } finally {
      releaseCanvas(canvas);
    }
  }, [regions, coverColor]);

  const openPreview = useCallback(async () => {
    if (busyExport.current || !imageRef.current) return;
    busyExport.current = true;
    setExportError(null);
    const mySession = session.current;
    try {
      const blob = await renderCleaned();
      if (mySession !== session.current) return;
      const p = { blob, url: URL.createObjectURL(blob) };
      previewRef.current = p;
      setPreview(p);
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'The preview could not be created.');
    } finally {
      busyExport.current = false;
    }
  }, [renderCleaned]);

  const download = useCallback(
    async (existing?: Blob) => {
      const img = imageRef.current;
      if (busyExport.current || !img) return; // no duplicate exports
      busyExport.current = true;
      setExporting(true);
      setExportError(null);
      const mySession = session.current;
      try {
        const blob = existing ?? (await renderCleaned());
        if (mySession !== session.current) return;
        const name = cleanedFileName(img.fileName);
        triggerDownload(blob, name);
        setStatus(
          selectedCount === 0
            ? `Downloaded ${name}. No areas were covered.`
            : `Downloaded ${name} with ${selectedCount} area${selectedCount === 1 ? '' : 's'} covered.`,
        );
      } catch (err) {
        setExportError(err instanceof Error ? err.message : 'The image could not be exported.');
      } finally {
        busyExport.current = false;
        setExporting(false);
      }
    },
    [renderCleaned, selectedCount],
  );

  // ---- Keyboard & paste -------------------------------------------------
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!imageRef.current || previewRef.current || helpOpen.current || isFormControl(e.target)) return;
      const mod = isMac ? e.metaKey : e.ctrlKey;
      const key = e.key.toLowerCase();
      if (mod && key === 'z' && !e.shiftKey) {
        e.preventDefault();
        canvasHandle.current?.cancelInteraction();
        dispatch({ type: 'undo' });
      } else if ((mod && key === 'z' && e.shiftKey) || (!isMac && e.ctrlKey && key === 'y')) {
        e.preventDefault();
        canvasHandle.current?.cancelInteraction();
        dispatch({ type: 'redo' });
      } else if (e.key === 'Escape') {
        if (canvasHandle.current?.cancelInteraction()) e.preventDefault();
        else if (editor.focusedId) dispatch({ type: 'focus', id: null });
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && editor.focusedId) {
        e.preventDefault();
        dispatch({ type: 'remove', id: editor.focusedId });
      } else if (e.key.startsWith('Arrow') && editor.focusedId && e.target instanceof HTMLCanvasElement) {
        const region = regions.find((r) => r.id === editor.focusedId);
        if (!region) return;
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        const img = imageRef.current;
        dispatch({ type: 'updateRect', id: region.id, rect: moveRect(region.rect, dx, dy, img.width, img.height) });
      }
    };
    const onPaste = (e: ClipboardEvent) => {
      if (isFormControl(e.target) || previewRef.current || helpOpen.current) return;
      const file = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith('image/'));
      if (file) {
        e.preventDefault();
        void loadFile(file);
      }
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('paste', onPaste);
    };
  }, [editor.focusedId, regions, loadFile]);

  // F1 or "?" opens Help from anywhere (except while typing or in another dialog).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (helpOpen.current || previewRef.current || isFormControl(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'F1' || e.key === '?') {
        e.preventDefault();
        canvasHandle.current?.cancelInteraction();
        setHelp({ topic: 'start' });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const onZoomChange = useCallback((s: number) => setZoom(s), []);
  const scanning = scan.kind === 'scanning';

  return (
    <div className="app" data-app-state={appState} data-testid="app">
      <header className="header">
        <div className="header__brand">
          <svg className="header__logo" viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="7" fill="currentColor" />
            <rect x="6" y="9" width="20" height="5" rx="1" fill="#fff" />
            <rect x="6" y="18" width="20" height="5" rx="1" fill="#000" />
          </svg>
          <div>
            <h1 className="header__title">Before You Share</h1>
            <p className="header__tagline">Hide private details before sharing screenshots.</p>
          </div>
        </div>
        <div className="header__actions">
          <p className="header__privacy">
            <span aria-hidden="true">🔒</span> Images stay on your device
          </p>
          <HelpMenu
            onOpen={(t) => {
              canvasHandle.current?.cancelInteraction();
              setHelp(t);
            }}
          />
        </div>
      </header>

      <main className="main" id="main">
        {loadError && (
          <div className="notice notice--error" role="alert" data-testid="load-error">
            <p>{loadError}</p>
            <button type="button" className="btn btn--small" onClick={() => replaceInput.current?.click()}>
              Try another file
            </button>
            <button type="button" className="btn btn--small btn--ghost" onClick={() => setLoadError(null)}>
              Dismiss
            </button>
          </div>
        )}

        {!image ? (
          <UploadArea onFile={(f) => void loadFile(f)} busy={loading} />
        ) : (
          <div
            className="editor"
            onDragOver={(e) => {
              if (e.dataTransfer.types.includes('Files')) e.preventDefault();
            }}
            onDrop={(e) => {
              const file = e.dataTransfer.files[0];
              if (file) {
                e.preventDefault();
                void loadFile(file);
              }
            }}
          >
            <Toolbar
              tool={tool}
              onTool={setTool}
              zoom={zoom}
              onZoomIn={() => canvasHandle.current?.zoomBy(1.25)}
              onZoomOut={() => canvasHandle.current?.zoomBy(1 / 1.25)}
              onFit={() => canvasHandle.current?.fit()}
              canUndo={selectCanUndo(editor)}
              canRedo={selectCanRedo(editor)}
              onUndo={() => dispatch({ type: 'undo' })}
              onRedo={() => dispatch({ type: 'redo' })}
              onRemoveAll={() => dispatch({ type: 'reset' })}
              hasRegions={regions.length > 0 || editor.history.present.rejected.length > 0}
              coverColor={coverColor}
              onCoverColor={setCoverColor}
              onPreview={() => void openPreview()}
              onDownload={() => void download()}
              onReplace={() => replaceInput.current?.click()}
              onClear={clearImage}
              exporting={exporting}
              editingDisabled={loading}
              isMac={isMac}
            />

            <div className="scanbar" data-testid="scanbar">
              {scanning ? (
                <>
                  <div className="scanbar__progress">
                    <label htmlFor="scan-progress" className="scanbar__label">
                      {scan.phase === 'loading' ? 'Loading text recognition…' : 'Reading text…'}
                    </label>
                    <progress id="scan-progress" max={1} value={scan.progress} data-testid="scan-progress">
                      {Math.round(scan.progress * 100)}%
                    </progress>
                    <span className="scanbar__pct">{Math.round(scan.progress * 100)}%</span>
                  </div>
                  <button type="button" className="btn" onClick={cancelScan} data-testid="cancel-scan">
                    Cancel scan
                  </button>
                </>
              ) : (
                <>
                  <button type="button" className="btn btn--primary" onClick={() => void startScan()} disabled={loading} data-testid="scan-button">
                    {scan.kind === 'failed' ? 'Retry scan' : scan.kind === 'done' || scan.kind === 'cancelled' ? 'Scan again' : 'Scan image'}
                  </button>
                  <span className="scanbar__hint">
                    {scan.kind === 'idle' && 'Looks for email addresses, phone numbers and account numbers. Text is read on this device.'}
                    {scan.kind === 'done' &&
                      (scan.count === 0
                        ? 'No automatic matches found. Review the image and cover anything private manually.'
                        : `${scan.count} possible sensitive item${scan.count === 1 ? '' : 's'} found. Review the list.`)}
                    {scan.kind === 'cancelled' && 'Scan cancelled. Your covers are unchanged.'}
                  </span>
                </>
              )}
            </div>

            {scan.kind === 'failed' && (
              <div className="notice notice--error" role="alert" data-testid="scan-error">
                <p>{scan.message}</p>
              </div>
            )}
            {exportError && (
              <div className="notice notice--error" role="alert" data-testid="export-error">
                <p>{exportError}</p>
              </div>
            )}

            <div className="editor__body">
              <div className="editor__stage">
                <EditorCanvas
                  image={image}
                  regions={regions}
                  focusedId={editor.focusedId}
                  tool={tool}
                  coverColor={coverColor}
                  disabled={loading || !!preview || !!help}
                  dispatch={dispatch}
                  onZoomChange={onZoomChange}
                  handleRef={canvasHandle}
                />
                {loading && (
                  <div className="editor__overlay" aria-hidden="true">
                    Opening image…
                  </div>
                )}
              </div>
              <FindingsPanel
                regions={regions}
                focusedId={editor.focusedId}
                dispatch={dispatch}
                disabled={loading}
                scanned={scan.kind === 'done'}
                scanning={scanning}
                onShow={(r) => {
                  dispatch({ type: 'focus', id: r.id });
                  canvasHandle.current?.reveal(r.rect);
                }}
              />
            </div>

            <div className="editor__footer">
              <p className="reminder">Check the preview before sharing. Automatic detection may miss details.</p>
              {selectedCount === 0 && (
                <p className="notice notice--warning notice--inline" data-testid="no-selection-note">
                  No areas are selected for covering. A download now will contain no covering.
                </p>
              )}
              <p className="shortcuts">
                Shortcuts: Delete removes the selected cover · Esc cancels · {isMac ? '⌘Z / ⇧⌘Z' : 'Ctrl+Z / Ctrl+Y'} undo/redo · arrow
                keys nudge (on the image)
              </p>
            </div>
          </div>
        )}

        <input
          ref={replaceInput}
          type="file"
          accept={ACCEPT_ATTRIBUTE}
          className="visually-hidden"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="replace-input"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void loadFile(file);
          }}
        />
      </main>

      <footer className="footer">
        <p>
          <strong>Privacy:</strong> Images stay on your device. Opening, text recognition, covering and export all run in this browser
          tab; nothing you add is uploaded, stored or tracked. The first scan downloads the text-recognition engine and English
          language data (about 7 MB) from this website. Clearing the image removes it from this page, but browsers do not guarantee
          memory is wiped immediately.
        </p>
      </footer>

      <div className="visually-hidden" role="status" aria-live="polite" data-testid="status">
        {status}
      </div>

      {help && <HelpDialog target={help} isMac={isMac} onNavigate={setHelp} onClose={() => setHelp(null)} />}

      {preview && image && (
        <PreviewDialog
          url={preview.url}
          width={image.width}
          height={image.height}
          fileName={cleanedFileName(image.fileName)}
          selectedCount={selectedCount}
          exporting={exporting}
          onDownload={() => void download(preview.blob)}
          onClose={closePreview}
        />
      )}
    </div>
  );
}
