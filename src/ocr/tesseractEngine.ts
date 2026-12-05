import { config } from '../config';
import { normalizeTesseractPage, type TesseractPageLike } from './normalize';
import { OcrAbortedError, type OcrEngine, type OcrProgress, type OcrResult } from './types';

type TesseractModule = typeof import('tesseract.js');
type TesseractWorker = Awaited<ReturnType<TesseractModule['createWorker']>>;

/** Time allowed to download and initialise the OCR engine before failing. */
const INIT_TIMEOUT_MS = 120_000;

/**
 * Tesseract.js engine using a dedicated Web Worker. The worker script, WASM
 * core and English data are served from this app's origin (public/ocr), and
 * cacheMethod "none" stops Tesseract.js writing language data to IndexedDB.
 * Cancelling terminates the worker; a fresh one is created on the next scan.
 */
export class TesseractEngine implements OcrEngine {
  private worker: Promise<TesseractWorker> | null = null;
  private onProgress: ((p: OcrProgress) => void) | null = null;

  private createWorker(): Promise<TesseractWorker> {
    const base = new URL(config.ocrAssetBase + '/', window.location.href).href.replace(/\/$/, '');
    const init = (async () => {
      const { createWorker, OEM } = await import('tesseract.js');
      return createWorker('eng', OEM.LSTM_ONLY, {
        workerPath: `${base}/worker.min.js`,
        corePath: `${base}/core`,
        langPath: `${base}/lang`,
        workerBlobURL: false,
        cacheMethod: 'none',
        gzip: true,
        logger: (m) => {
          const cb = this.onProgress;
          if (!cb) return;
          if (m.status === 'recognizing text') {
            cb({ phase: 'recognizing', progress: 0.3 + 0.7 * clamp01(m.progress) });
          } else {
            cb({ phase: 'loading', progress: 0.3 * clamp01(m.progress) * 0.99 });
          }
        },
        // Errors are surfaced through the rejected promises instead.
        errorHandler: () => {},
      });
    })();
    return withTimeout(init, INIT_TIMEOUT_MS, 'The text recognition engine took too long to load.').catch((err) => {
      // If initialisation finishes after a timeout, don't leak the worker.
      init.then((w) => w.terminate()).catch(() => {});
      throw err;
    });
  }

  async recognize(
    canvas: HTMLCanvasElement,
    _scale: number,
    onProgress: (p: OcrProgress) => void,
    signal: AbortSignal,
  ): Promise<OcrResult> {
    if (signal.aborted) throw new OcrAbortedError();
    this.onProgress = onProgress;
    onProgress({ phase: 'loading', progress: 0 });

    let abortListener: (() => void) | null = null;
    const aborted = new Promise<never>((_, reject) => {
      abortListener = () => {
        void this.terminate();
        reject(new OcrAbortedError());
      };
      signal.addEventListener('abort', abortListener, { once: true });
    });

    try {
      if (!this.worker) this.worker = this.createWorker();
      const workerPromise = this.worker;
      workerPromise.catch(() => {
        if (this.worker === workerPromise) this.worker = null;
      });
      const worker = await Promise.race([workerPromise, aborted]);
      const result = await Promise.race([worker.recognize(canvas, {}, { blocks: true, text: false }), aborted]);
      onProgress({ phase: 'recognizing', progress: 1 });
      return normalizeTesseractPage(result.data as unknown as TesseractPageLike);
    } catch (err) {
      if (signal.aborted) throw new OcrAbortedError();
      // A failed worker may be in a bad state; start fresh next time.
      await this.terminate();
      throw err;
    } finally {
      if (abortListener) signal.removeEventListener('abort', abortListener);
      this.onProgress = null;
    }
  }

  async terminate(): Promise<void> {
    const current = this.worker;
    this.worker = null;
    this.onProgress = null;
    if (!current) return;
    try {
      const w = await current;
      await w.terminate();
    } catch {
      // Worker never started or already gone.
    }
  }
}

function clamp01(n: number): number {
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}

function withTimeout<T>(p: Promise<T>, ms: number, message: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(message)), ms);
    p.then(
      (v) => {
        clearTimeout(t);
        resolve(v);
      },
      (e) => {
        clearTimeout(t);
        reject(e);
      },
    );
  });
}
