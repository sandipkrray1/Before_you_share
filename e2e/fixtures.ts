import type { Page } from '@playwright/test';
import { FAKE, type TextSpec } from './helpers';

/** Layout of the synthetic screenshot used by the mocked-OCR tests (600×400). */
export const SCREEN = { width: 600, height: 400 };

export const SCREEN_TEXTS: TextSpec[] = [
  { text: `Email: ${FAKE.email}`, x: 40, y: 60, size: 22 },
  { text: `Phone: ${FAKE.phone}`, x: 40, y: 140, size: 22 },
  { text: `Alt: ${FAKE.email2}`, x: 40, y: 220, size: 22 },
];

type W = { text: string; x: number; y: number; width: number; height: number; confidence?: number };

/** Deterministic OCR output matching SCREEN_TEXTS (canonical coordinates). */
export const FIXTURE_LINES: W[][] = [
  [
    { text: 'Email:', x: 40, y: 60, width: 66, height: 26 },
    { text: FAKE.email, x: 112, y: 60, width: 220, height: 26, confidence: 91 },
  ],
  [
    { text: 'Phone:', x: 40, y: 140, width: 72, height: 26 },
    { text: '+91', x: 118, y: 140, width: 38, height: 26, confidence: 88 },
    { text: '98765', x: 162, y: 140, width: 62, height: 26, confidence: 90 },
    { text: '43210', x: 230, y: 140, width: 62, height: 26, confidence: 92 },
  ],
  [
    { text: 'Alt:', x: 40, y: 220, width: 38, height: 26 },
    { text: FAKE.email2, x: 84, y: 220, width: 210, height: 26, confidence: 87 },
  ],
];

export async function useOcrFixture(
  page: Page,
  fixture: { mode: 'success' | 'fail' | 'hang'; delayMs?: number; lines?: W[][] },
) {
  await page.addInitScript((f) => {
    (window as unknown as { __BYS_OCR_FIXTURE__: unknown }).__BYS_OCR_FIXTURE__ = f;
  }, fixture);
}

export async function ocrStats(page: Page) {
  return page.evaluate(() => (window as unknown as { __BYS_OCR_STATS__?: { started: number; completed: number; aborted: number } }).__BYS_OCR_STATS__ ?? null);
}
