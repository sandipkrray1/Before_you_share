import type { OcrResult } from '../ocr/types';
import type { Detection } from '../editor/regions';
import { maskEmail } from './mask';
import { buildLineIndex, filterIndexedLine, mapRangeToRect, padDetection, type IndexedLine } from './textIndex';

export interface TextMatch {
  start: number;
  end: number;
  value: string;
}

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,24}(?![A-Za-z0-9])/g;

/** Find email addresses in plain text. */
export function findEmails(text: string): TextMatch[] {
  const matches: TextMatch[] = [];
  for (const m of text.matchAll(EMAIL_RE)) {
    let start = m.index;
    let value = m[0];
    // Trim punctuation that cannot start a local part.
    const lead = /^[._%+-]+/.exec(value)?.[0].length ?? 0;
    start += lead;
    value = value.slice(lead);
    const [local] = value.split('@');
    if (!local || local.startsWith('.') || local.endsWith('.') || local.includes('..')) continue;
    matches.push({ start, end: start + value.length, value });
  }
  return matches;
}

/**
 * OCR often inserts spaces around "@" and before "." ("jane.doe @ example .com").
 * Drop a space when the neighbouring non-space character is "@", or when the
 * next character is ".". Spaces *after* a dot are kept so a sentence-ending
 * "a@b.com. Next" does not merge into the next word.
 */
export function compactForEmail(line: IndexedLine): IndexedLine {
  const t = line.text;
  return filterIndexedLine(line, (i) => {
    if (t[i] !== ' ') return true;
    let p = i - 1;
    while (p >= 0 && t[p] === ' ') p--;
    let n = i + 1;
    while (n < t.length && t[n] === ' ') n++;
    const prev = p >= 0 ? t[p] : '';
    const next = n < t.length ? t[n] : '';
    if (!prev || !next) return true;
    if (prev === '@' || next === '@') return false;
    if (next === '.' && /[A-Za-z0-9]/.test(t[n + 1] ?? '')) return false;
    return true;
  });
}

export function detectEmails(ocr: OcrResult): Detection[] {
  const detections: Detection[] = [];
  for (const line of buildLineIndex(ocr)) {
    const compact = compactForEmail(line);
    for (const m of findEmails(compact.text)) {
      const mapped = mapRangeToRect(ocr, compact, m.start, m.end);
      if (!mapped) continue;
      detections.push({
        category: 'email',
        rect: padDetection(mapped.rect),
        maskedSnippet: maskEmail(m.value),
        ocrConfidence: mapped.ocrConfidence,
      });
    }
  }
  return detections;
}
