import type { OcrResult, OcrWord } from '../../src/ocr/types';

/**
 * Build a synthetic OCR result. Each line is a list of words; words are laid
 * out left to right with `charWidth` px per character and `gap` px between
 * words. All data is fake.
 */
export function makeOcr(
  lines: string[][],
  opts: { charWidth?: number; gap?: number; lineHeight?: number; top?: number; left?: number; withChars?: boolean } = {},
): OcrResult {
  const { charWidth = 10, gap = 10, lineHeight = 20, top = 10, left = 10, withChars = false } = opts;
  const words: OcrWord[] = [];
  const outLines = lines.map((line, lineIndex) => {
    let x = left;
    const y = top + lineIndex * (lineHeight + 10);
    const wordIds = line.map((text) => {
      const id = words.length;
      const width = text.length * charWidth;
      words.push({
        id,
        text,
        bbox: { x, y, width, height: lineHeight },
        confidence: 90,
        lineIndex,
        chars: withChars
          ? [...text].map((c, i) => ({ text: c, bbox: { x: x + i * charWidth, y, width: charWidth, height: lineHeight } }))
          : undefined,
      });
      x += width + gap;
      return id;
    });
    const last = words[wordIds[wordIds.length - 1]];
    return {
      index: lineIndex,
      wordIds,
      bbox: { x: left, y, width: last.bbox.x + last.bbox.width - left, height: lineHeight },
    };
  });
  return { words, lines: outLines };
}
