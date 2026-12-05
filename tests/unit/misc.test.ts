import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { detectSensitiveInformation } from '../../src/detect';
import { mapRangeToRect, buildLineIndex } from '../../src/detect/textIndex';
import { cleanedFileName, readHeaderDimensions, sniffImageKind } from '../../src/image/validate';
import { normalizeTesseractPage, scaleOcrResult } from '../../src/ocr/normalize';
import { chooseOcrScale } from '../../src/ocr/ocrService';
import { makeOcr } from './helpers';

describe('multi-token match → box mapping', () => {
  it('unions partial first and last words', () => {
    const ocr = makeOcr([['abcd', 'efgh']], { charWidth: 10, gap: 10, left: 0 });
    const [line] = buildLineIndex(ocr); // "abcd efgh"
    // "cd ef" = chars 2..7
    const m = mapRangeToRect(ocr, line, 2, 7)!;
    expect(m.rect.x).toBe(20);
    expect(m.rect.x + m.rect.width).toBe(70); // "efgh" starts at 50, "ef" ends at 70
    expect(m.wordIds).toEqual([0, 1]);
  });

  it('uses per-character boxes when available', () => {
    const ocr = makeOcr([['abcd']], { charWidth: 10, left: 0, withChars: true });
    ocr.words[0].chars![2].bbox = { x: 25, y: 10, width: 4, height: 20 };
    const [line] = buildLineIndex(ocr);
    const m = mapRangeToRect(ocr, line, 2, 3)!;
    expect(m.rect).toMatchObject({ x: 25, width: 4 });
  });
});

describe('detectSensitiveInformation', () => {
  it('finds email and phone, sorted top to bottom, without reporting digits inside the email', () => {
    const ocr = makeOcr([['Call', '+91', '98765', '43210'], ['Mail', 'user9876543210@example.com']]);
    const found = detectSensitiveInformation(ocr);
    expect(found.map((f) => f.category)).toEqual(['phone', 'email']);
  });
});

describe('Tesseract output normalisation (v7 blocks format)', () => {
  const page = {
    blocks: [
      {
        paragraphs: [
          {
            lines: [
              {
                bbox: { x0: 10, y0: 20, x1: 200, y1: 40 },
                words: [
                  { text: 'Hi', confidence: 95.5, bbox: { x0: 10, y0: 20, x1: 40, y1: 40 }, symbols: [
                    { text: 'H', bbox: { x0: 10, y0: 20, x1: 25, y1: 40 } },
                    { text: 'i', bbox: { x0: 26, y0: 20, x1: 40, y1: 40 } },
                  ] },
                  { text: ' ', confidence: 0, bbox: { x0: 41, y0: 20, x1: 42, y1: 40 } },
                  { text: 'there', confidence: 80, bbox: { x0: 50, y0: 20, x1: 200, y1: 40 }, symbols: [] },
                ],
              },
              { bbox: { x0: 0, y0: 0, x1: 0, y1: 0 }, words: [] },
            ],
          },
        ],
      },
    ],
  };

  it('produces words, lines, confidence and char boxes', () => {
    const r = normalizeTesseractPage(page);
    expect(r.lines).toHaveLength(1);
    expect(r.words.map((w) => w.text)).toEqual(['Hi', 'there']);
    expect(r.words[0]).toMatchObject({ confidence: 95.5, lineIndex: 0, bbox: { x: 10, y: 20, width: 30, height: 20 } });
    expect(r.words[0].chars).toHaveLength(2);
    expect(r.words[1].chars).toBeUndefined();
    expect(r.lines[0].wordIds).toEqual([0, 1]);
  });

  it('handles a page without blocks', () => {
    expect(normalizeTesseractPage({ blocks: null })).toEqual({ words: [], lines: [] });
  });

  it('maps downscaled OCR coordinates back to canonical space', () => {
    const r = scaleOcrResult(normalizeTesseractPage(page), 2);
    expect(r.words[0].bbox).toEqual({ x: 20, y: 40, width: 60, height: 40 });
    expect(r.words[0].chars![1].bbox.x).toBe(52);
  });

  it('chooses OCR scale within limits', () => {
    expect(chooseOcrScale(800, 600, 4000)).toBe(2);
    expect(chooseOcrScale(3000, 2000, 4000)).toBe(1);
    expect(chooseOcrScale(8000, 2000, 4000)).toBe(0.5);
  });
});

describe('file validation', () => {
  it('sniffs PNG and JPEG magic bytes', () => {
    expect(sniffImageKind(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe('png');
    expect(sniffImageKind(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe('jpeg');
    expect(sniffImageKind(new TextEncoder().encode('GIF89a'))).toBe(null);
  });

  it('reads PNG header dimensions', () => {
    const b = new Uint8Array(24);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
    new DataView(b.buffer).setUint32(16, 5000);
    new DataView(b.buffer).setUint32(20, 9000);
    expect(readHeaderDimensions(b, 'png')).toEqual({ width: 5000, height: 9000 });
  });

  it('reads JPEG SOF dimensions after an APP segment', () => {
    const b = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x01, 0x2c, 0x02, 0x58]);
    expect(readHeaderDimensions(b, 'jpeg')).toEqual({ width: 600, height: 300 });
  });

  it('builds safe output filenames', () => {
    expect(cleanedFileName('Screenshot 2026-01-01 at 10.00.png')).toBe('Screenshot_2026-01-01_at_10.00_cleaned.png');
    expect(cleanedFileName('../../etc/passwd.jpg')).toBe('passwd_cleaned.png');
    expect(cleanedFileName('.png')).toBe('image_cleaned.png');
    expect(cleanedFileName('ünïcödé<>:"|?*.jpeg')).toBe('unicode_cleaned.png');
    expect(cleanedFileName('<>:"|?*.png')).toBe('image_cleaned.png');
  });
});

describe('deployment security headers', () => {
  const source: Record<string, string> = JSON.parse(readFileSync('security-headers.json', 'utf8'));

  it('public/_headers matches security-headers.json', () => {
    const text = readFileSync('public/_headers', 'utf8');
    for (const [k, v] of Object.entries(source)) expect(text).toContain(`${k}: ${v}`);
  });

  it('vercel.json matches security-headers.json', () => {
    const vercel = JSON.parse(readFileSync('vercel.json', 'utf8'));
    const headers = Object.fromEntries(vercel.headers[0].headers.map((h: { key: string; value: string }) => [h.key, h.value]));
    expect(headers).toEqual(source);
  });

  it('CSP only allows this origin for scripts, workers and network', () => {
    const csp = source['Content-Security-Policy'];
    expect(csp).toContain("connect-src 'self'");
    expect(csp).toContain("worker-src 'self'");
    expect(csp).toMatch(/script-src 'self' 'wasm-unsafe-eval';/);
    expect(csp).not.toMatch(/https?:/);
  });
});
