import type { Rect } from '../editor/geometry';

/**
 * Internal, library-independent OCR result. All boxes are in canonical image
 * coordinates once returned by the OCR service. This data lives in memory
 * only and must never be logged or persisted.
 */
export interface OcrChar {
  text: string;
  bbox: Rect;
}

export interface OcrWord {
  /** Index into OcrResult.words. */
  id: number;
  text: string;
  bbox: Rect;
  /** Tesseract word confidence 0–100 (how sure the engine is about these characters), or null. */
  confidence: number | null;
  /** Index into OcrResult.lines. */
  lineIndex: number;
  /** Per-character boxes when the engine provides them and they match `text`. */
  chars?: OcrChar[];
}

export interface OcrLine {
  index: number;
  wordIds: number[];
  bbox: Rect;
}

export interface OcrResult {
  words: OcrWord[];
  lines: OcrLine[];
}

export interface OcrProgress {
  /** 0..1 overall progress. */
  progress: number;
  /** Human-readable phase. */
  phase: 'loading' | 'recognizing';
}

/** Something that can recognise text in a canvas. */
export interface OcrEngine {
  /**
   * @param canvas The image to read (possibly rescaled; see `scale`).
   * @param scale  canvas pixels per canonical image pixel.
   * @returns Result in *canvas* coordinates.
   */
  recognize(
    canvas: HTMLCanvasElement,
    scale: number,
    onProgress: (p: OcrProgress) => void,
    signal: AbortSignal,
  ): Promise<OcrResult>;
  /** Stop all work and free the worker. Safe to call repeatedly. */
  terminate(): Promise<void>;
}

export class OcrAbortedError extends Error {
  constructor() {
    super('OCR was cancelled.');
    this.name = 'OcrAbortedError';
  }
}
