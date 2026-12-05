import { padRect, type Rect } from '../editor/geometry';
import type { OcrResult, OcrWord } from '../ocr/types';

/**
 * Searchable text for one OCR line, with a mapping from every character back
 * to the word (token) it came from. Inserted separators map to -1.
 */
export interface IndexedLine {
  lineIndex: number;
  text: string;
  /** Word id for each character of `text`, or -1 for an inserted space. */
  charWord: number[];
  /** Character offset within that word, or -1. */
  charOffset: number[];
}

/** Join the words of each line with single spaces, keeping the char→word map. */
export function buildLineIndex(ocr: OcrResult): IndexedLine[] {
  return ocr.lines.map((line) => {
    let text = '';
    const charWord: number[] = [];
    const charOffset: number[] = [];
    line.wordIds.forEach((wordId, i) => {
      if (i > 0) {
        text += ' ';
        charWord.push(-1);
        charOffset.push(-1);
      }
      const word = ocr.words[wordId];
      for (let c = 0; c < word.text.length; c++) {
        charWord.push(wordId);
        charOffset.push(c);
      }
      text += word.text;
    });
    return { lineIndex: line.index, text, charWord, charOffset };
  });
}

/**
 * Remove characters from an indexed line while keeping the mapping intact.
 * `keep(i)` decides for each index.
 */
export function filterIndexedLine(line: IndexedLine, keep: (i: number) => boolean): IndexedLine {
  let text = '';
  const charWord: number[] = [];
  const charOffset: number[] = [];
  for (let i = 0; i < line.text.length; i++) {
    if (!keep(i)) continue;
    text += line.text[i];
    charWord.push(line.charWord[i]);
    charOffset.push(line.charOffset[i]);
  }
  return { lineIndex: line.lineIndex, text, charWord, charOffset };
}

/** Box of characters [from, to) of a word, using per-character boxes when available. */
export function wordSubRect(word: OcrWord, from: number, to: number): Rect {
  const len = word.text.length;
  if (from <= 0 && to >= len) return word.bbox;
  if (word.chars && word.chars.length === len) {
    const boxes = word.chars.slice(from, to).map((c) => c.bbox);
    const x0 = Math.min(...boxes.map((b) => b.x));
    const x1 = Math.max(...boxes.map((b) => b.x + b.width));
    return { x: x0, y: word.bbox.y, width: x1 - x0, height: word.bbox.height };
  }
  // Proportional estimate: assume characters share the word width evenly.
  const cw = word.bbox.width / Math.max(1, len);
  return { x: word.bbox.x + cw * from, y: word.bbox.y, width: cw * (to - from), height: word.bbox.height };
}

export interface MappedMatch {
  rect: Rect;
  wordIds: number[];
  /** Mean OCR confidence of the involved words, if all have one. */
  ocrConfidence?: number;
}

/**
 * Map a character range [start, end) of an indexed line to an image box: the
 * union of the matched portion of every word it touches.
 */
export function mapRangeToRect(ocr: OcrResult, line: IndexedLine, start: number, end: number): MappedMatch | null {
  const perWord = new Map<number, { from: number; to: number }>();
  for (let i = start; i < end; i++) {
    const w = line.charWord[i];
    if (w < 0) continue;
    const off = line.charOffset[i];
    const entry = perWord.get(w);
    if (entry) {
      entry.from = Math.min(entry.from, off);
      entry.to = Math.max(entry.to, off + 1);
    } else {
      perWord.set(w, { from: off, to: off + 1 });
    }
  }
  if (perWord.size === 0) return null;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const confidences: number[] = [];
  for (const [wordId, { from, to }] of perWord) {
    const word = ocr.words[wordId];
    const r = wordSubRect(word, from, to);
    x0 = Math.min(x0, r.x);
    y0 = Math.min(y0, r.y);
    x1 = Math.max(x1, r.x + r.width);
    y1 = Math.max(y1, r.y + r.height);
    if (word.confidence !== null) confidences.push(word.confidence);
  }
  const wordIds = [...perWord.keys()].sort((a, b) => a - b);
  return {
    rect: { x: x0, y: y0, width: x1 - x0, height: y1 - y0 },
    wordIds,
    ocrConfidence:
      confidences.length === wordIds.length ? confidences.reduce((a, b) => a + b, 0) / confidences.length : undefined,
  };
}

/** Small, bounded padding so anti-aliased edge pixels are covered too. */
export function padDetection(rect: Rect): Rect {
  const pad = Math.min(8, Math.max(2, Math.round(rect.height * 0.15)));
  return padRect(rect, pad);
}
