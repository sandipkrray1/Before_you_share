import { config } from '../config';
import type { LoadedImage } from '../image/loadImage';
import { releaseCanvas } from '../render/redact';
import { FixtureEngine, getOcrFixture } from './fixtureEngine';
import { scaleOcrResult } from './normalize';
import { TesseractEngine } from './tesseractEngine';
import type { OcrEngine, OcrProgress, OcrResult } from './types';

/**
 * Scale factor (OCR canvas px per canonical px). Small screenshots are
 * upscaled 2× because Tesseract reads tiny UI text poorly; large images are
 * downscaled so the longest edge is at most `maxDimension`.
 */
export function chooseOcrScale(width: number, height: number, maxDimension: number): number {
  const longest = Math.max(width, height);
  const cap = maxDimension / longest;
  const preferred = longest < 1600 ? 2 : 1;
  return Math.min(preferred, cap);
}

let sharedEngine: OcrEngine | null = null;

export function getOcrEngine(): OcrEngine {
  if (!sharedEngine) {
    const fixture = config.enableTestHooks ? getOcrFixture() : undefined;
    sharedEngine = fixture ? new FixtureEngine(fixture) : new TesseractEngine();
  }
  return sharedEngine;
}

/** Terminate the OCR worker (e.g. when the image is cleared). */
export async function disposeOcrEngine(): Promise<void> {
  const engine = sharedEngine;
  sharedEngine = null;
  await engine?.terminate();
}

/**
 * Run OCR over the canonical image and return words/lines in canonical
 * coordinates. The pixels never leave the browser: they are drawn to a canvas
 * and handed to the local Web Worker.
 */
export async function recognizeImage(
  image: LoadedImage,
  onProgress: (p: OcrProgress) => void,
  signal: AbortSignal,
  engine: OcrEngine = getOcrEngine(),
): Promise<OcrResult> {
  const scale = chooseOcrScale(image.width, image.height, config.ocrMaxDimension);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context is unavailable.');
  // Flatten transparency onto white so dark text on transparent PNGs is readable.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(image.bitmap, 0, 0, canvas.width, canvas.height);
  const actualScale = canvas.width / image.width;
  try {
    const result = await engine.recognize(canvas, actualScale, onProgress, signal);
    return scaleOcrResult(result, 1 / actualScale);
  } finally {
    releaseCanvas(canvas);
  }
}
