import type { Detection } from '../editor/regions';
import type { OcrResult } from '../ocr/types';
import type { TextMatch } from './email';
import { maskAccount } from './mask';
import { buildLineIndex, mapRangeToRect, padDetection } from './textIndex';

/**
 * Account number detection. A number is only reported when it follows an
 * account keyword, so ordinary numbers (order ids, amounts, dates) are left
 * alone. Only the number is covered, not the label.
 *
 * Keywords: "account", "acct", "acc", "a/c", and "ac" when followed by
 * "no"/"number", each optionally followed by "no", "number", "num", "nr",
 * "#", "is", and separators such as ":", "-", "–", "=".
 *
 *   Account - 134455656        A/c No: 1234 5678 9012
 *   Acct #: 000123456789       Account number is 12-3456-7890
 *   Acc. No. XXXXXX5656        Savings account 50100123456789
 *
 * The number may also start the next line when the label ends a line:
 *
 *   Account number:
 *   134455656
 *
 * Numbers: 8–18 digits, optionally grouped with spaces or hyphens; or a
 * partly masked form ("XXXX XXXX 5656", "****5656") with at least 3 digits
 * and at least 8 characters in total.
 */

// Account keyword at the END of the text before a number.
const KEYWORD_RE =
  /(?:\b(?:account|acct|acc)\b|\ba\/c\b|\bac\b(?=\.?\s*(?:no|number|num)\b))\.?\s*(?:(?:no|number|num|nr)\b\.?\s*)?(?:#\s*)?(?:is\b\s*)?[:#\-–—=]*\s*$/i;

// A digit run, optionally starting with mask characters (X, *, •).
// It must not start or end inside a word, email or longer code. A leading
// "-" or "." is allowed so "Account -134455656" and "Acc.No.12345678" match.
const CANDIDATE_RE = /(?<![\w@+/\\])(?:[Xx*•][Xx*•\s-]*)?\d[\d\s-]*\d(?![\w@])/g;

const MIN_DIGITS = 8;
const MAX_DIGITS = 18;

/**
 * Trim a candidate to at most MAX_DIGITS digits, dropping whole trailing
 * groups, and decide whether it is a plausible account number.
 */
function validate(raw: string): string | null {
  const groups = raw.split(/(?<=\d)(?=[\s-])|(?<=[\s-])(?=\d)/);
  let value = '';
  let digits = 0;
  for (const g of groups) {
    const d = g.replace(/\D/g, '').length;
    if (digits + d > MAX_DIGITS) break;
    value += g;
    digits += d;
  }
  value = value.replace(/[\s-]+$/, '');
  const masked = (value.match(/[Xx*•]/g) ?? []).length;
  if (masked > 0) return digits >= 3 && masked + digits >= MIN_DIGITS ? value : null;
  return digits >= MIN_DIGITS && digits <= MAX_DIGITS ? value : null;
}

/** True when `text` ends with an account keyword (and its separators). */
export function endsWithAccountKeyword(text: string): boolean {
  return KEYWORD_RE.test(text);
}

/**
 * Find account numbers in one line of text. With `labelOnPreviousLine`, a
 * number at the very start of the line counts even without a keyword before it.
 */
export function findAccountNumbers(text: string, labelOnPreviousLine = false): TextMatch[] {
  const results: TextMatch[] = [];
  for (const m of text.matchAll(CANDIDATE_RE)) {
    const before = text.slice(0, m.index);
    const atLineStart = /^[\s:#\-–—=]*$/.test(before);
    if (!endsWithAccountKeyword(before) && !(labelOnPreviousLine && atLineStart)) continue;
    const value = validate(m[0]);
    if (!value) continue;
    results.push({ start: m.index, end: m.index + value.length, value });
  }
  return results;
}

export function detectAccountNumbers(ocr: OcrResult): Detection[] {
  const detections: Detection[] = [];
  const lines = buildLineIndex(ocr);
  lines.forEach((line, i) => {
    // A label that ends the previous line applies only if that line is just above this one.
    const prev = i > 0 ? lines[i - 1] : null;
    const prevBox = i > 0 ? ocr.lines[i - 1].bbox : null;
    const box = ocr.lines[i].bbox;
    const labelAbove =
      !!prev &&
      !!prevBox &&
      endsWithAccountKeyword(prev.text) &&
      box.y >= prevBox.y &&
      box.y - (prevBox.y + prevBox.height) <= Math.max(prevBox.height, box.height) * 1.5;

    for (const m of findAccountNumbers(line.text, labelAbove)) {
      const mapped = mapRangeToRect(ocr, line, m.start, m.end);
      if (!mapped) continue;
      detections.push({
        category: 'account',
        rect: padDetection(mapped.rect),
        maskedSnippet: maskAccount(m.value),
        ocrConfidence: mapped.ocrConfidence,
      });
    }
  });
  return detections;
}
