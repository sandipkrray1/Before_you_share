import type { Rect } from '../editor/geometry';
import type { OcrChar, OcrLine, OcrResult, OcrWord } from './types';

/**
 * Minimal structural types for the parts of the Tesseract.js 7 `Page` object
 * we read (verified against node_modules/tesseract.js/src/index.d.ts, v7.0.0):
 * page.blocks[].paragraphs[].lines[].words[] with bbox {x0,y0,x1,y1},
 * confidence 0–100 and symbols[]. `blocks` is only populated when
 * recognize() is called with output `{ blocks: true }`.
 */
interface TBbox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}
interface TSymbol {
  text: string;
  bbox: TBbox;
}
interface TWord {
  text: string;
  confidence: number;
  bbox: TBbox;
  symbols?: TSymbol[] | null;
}
interface TLine {
  words: TWord[];
  bbox: TBbox;
}
export interface TesseractPageLike {
  blocks: { paragraphs: { lines: TLine[] }[] }[] | null;
}

const toRect = (b: TBbox): Rect => ({ x: b.x0, y: b.y0, width: Math.max(0, b.x1 - b.x0), height: Math.max(0, b.y1 - b.y0) });

export function normalizeTesseractPage(page: TesseractPageLike): OcrResult {
  const words: OcrWord[] = [];
  const lines: OcrLine[] = [];
  for (const block of page.blocks ?? []) {
    for (const paragraph of block.paragraphs ?? []) {
      for (const line of paragraph.lines ?? []) {
        const lineIndex = lines.length;
        const wordIds: number[] = [];
        for (const w of line.words ?? []) {
          const text = (w.text ?? '').trim();
          if (!text) continue;
          const id = words.length;
          let chars: OcrChar[] | undefined;
          const symbols = w.symbols ?? [];
          if (symbols.length > 0 && symbols.map((s) => s.text).join('') === text) {
            chars = symbols.map((s) => ({ text: s.text, bbox: toRect(s.bbox) }));
          }
          words.push({
            id,
            text,
            bbox: toRect(w.bbox),
            confidence: Number.isFinite(w.confidence) ? w.confidence : null,
            lineIndex,
            chars,
          });
          wordIds.push(id);
        }
        if (wordIds.length > 0) lines.push({ index: lineIndex, wordIds, bbox: toRect(line.bbox) });
      }
    }
  }
  // Re-index lines in case empty lines were skipped.
  return reindex(words, lines);
}

function reindex(words: OcrWord[], lines: OcrLine[]): OcrResult {
  const lineMap = new Map<number, number>();
  const outLines = lines.map((l, i) => {
    lineMap.set(l.index, i);
    return { ...l, index: i };
  });
  const outWords = words.map((w) => ({ ...w, lineIndex: lineMap.get(w.lineIndex) ?? w.lineIndex }));
  return { words: outWords, lines: outLines };
}

const scaleRect = (r: Rect, f: number): Rect => ({ x: r.x * f, y: r.y * f, width: r.width * f, height: r.height * f });

/** Multiply every coordinate by `factor` (e.g. 1/ocrScale to map back to canonical space). */
export function scaleOcrResult(result: OcrResult, factor: number): OcrResult {
  if (factor === 1) return result;
  return {
    words: result.words.map((w) => ({
      ...w,
      bbox: scaleRect(w.bbox, factor),
      chars: w.chars?.map((c) => ({ ...c, bbox: scaleRect(c.bbox, factor) })),
    })),
    lines: result.lines.map((l) => ({ ...l, bbox: scaleRect(l.bbox, factor) })),
  };
}
