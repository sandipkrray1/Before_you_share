import { OcrAbortedError, type OcrEngine, type OcrProgress, type OcrResult, type OcrWord } from './types';

/**
 * Deterministic OCR engine for browser tests. Only reachable when the app is
 * built with VITE_ENABLE_TEST_HOOKS=true (the `e2e` mode) AND a test has set
 * `window.__BYS_OCR_FIXTURE__` before the app loads.
 *
 * Fixture word boxes are given in canonical image coordinates and scaled to
 * the OCR canvas like a real engine would see them.
 */
export interface OcrFixture {
  mode: 'success' | 'fail' | 'hang';
  /** Delay before resolving, to make "scanning" observable. */
  delayMs?: number;
  /** Words grouped by line. */
  lines?: { text: string; x: number; y: number; width: number; height: number; confidence?: number }[][];
}

declare global {
  interface Window {
    __BYS_OCR_FIXTURE__?: OcrFixture;
    __BYS_OCR_STATS__?: { started: number; completed: number; aborted: number };
  }
}

export function getOcrFixture(): OcrFixture | undefined {
  return typeof window !== 'undefined' ? window.__BYS_OCR_FIXTURE__ : undefined;
}

export class FixtureEngine implements OcrEngine {
  private readonly fixture: OcrFixture;
  constructor(fixture: OcrFixture) {
    this.fixture = fixture;
  }

  async recognize(
    _canvas: HTMLCanvasElement,
    scale: number,
    onProgress: (p: OcrProgress) => void,
    signal: AbortSignal,
  ): Promise<OcrResult> {
    const stats = (window.__BYS_OCR_STATS__ ??= { started: 0, completed: 0, aborted: 0 });
    stats.started += 1;
    onProgress({ phase: 'loading', progress: 0.1 });
    const delay = this.fixture.mode === 'hang' ? 1e9 : (this.fixture.delayMs ?? 300);
    await new Promise<void>((resolve, reject) => {
      const t = setTimeout(resolve, delay);
      const mid = setTimeout(() => onProgress({ phase: 'recognizing', progress: 0.6 }), Math.min(delay / 2, 1000));
      signal.addEventListener(
        'abort',
        () => {
          clearTimeout(t);
          clearTimeout(mid);
          stats.aborted += 1;
          reject(new OcrAbortedError());
        },
        { once: true },
      );
    });
    if (this.fixture.mode === 'fail') throw new Error('Simulated OCR failure');
    const words: OcrWord[] = [];
    const lines = (this.fixture.lines ?? []).map((line, lineIndex) => {
      const wordIds = line.map((w) => {
        const id = words.length;
        words.push({
          id,
          text: w.text,
          bbox: { x: w.x * scale, y: w.y * scale, width: w.width * scale, height: w.height * scale },
          confidence: w.confidence ?? 90,
          lineIndex,
        });
        return id;
      });
      const boxes = wordIds.map((id) => words[id].bbox);
      const x0 = Math.min(...boxes.map((b) => b.x));
      const y0 = Math.min(...boxes.map((b) => b.y));
      const x1 = Math.max(...boxes.map((b) => b.x + b.width));
      const y1 = Math.max(...boxes.map((b) => b.y + b.height));
      return { index: lineIndex, wordIds, bbox: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } };
    });
    onProgress({ phase: 'recognizing', progress: 1 });
    stats.completed += 1;
    return { words, lines };
  }

  async terminate(): Promise<void> {}
}
