import type { Detection } from '../editor/regions';
import type { OcrResult } from '../ocr/types';
import type { TextMatch } from './email';
import { maskPhone } from './mask';
import { buildLineIndex, mapRangeToRect, padDetection } from './textIndex';

/**
 * Phone number detection, tuned for Indian mobile numbers with conservative
 * support for explicit international numbers.
 *
 * Accepted:
 * - +91 / 0091 followed by 10 digits (any spaces, hyphens or parentheses).
 * - 10-digit Indian mobiles starting 6–9 in common groupings
 *   (9876543210, 98765 43210, 987-654-3210, 98 7654 3210 …).
 * - 0-prefixed (09876543210) and 91-prefixed (919876543210) Indian mobiles.
 * - Other numbers with an explicit "+" country code and 8–15 digits (E.164).
 * - North-American style "(555) 123-4567".
 * - 7–13 digit numbers directly after a phone keyword ("Tel:", "Mobile", "Call").
 *
 * Plain numeric runs (order numbers, dates, amounts, card numbers) without one
 * of these signals are ignored.
 */

// A run of digits possibly separated by spaces, hyphens or parentheses,
// optionally starting with "+" or "00". Must not start inside a word.
const CANDIDATE_RE = /(?<![\w@+.-])(?:\+ ?|00)?\(?\d[\d \-()]*\d\)?/g;

const INDIAN_10_GROUPINGS = new Set(['10', '5,5', '3,3,4', '4,3,3', '3,4,3', '2,4,4']);
const INDIAN_0_GROUPINGS = new Set(['11', '1,10', '1,5,5', '5,6', '1,3,3,4']);
const INDIAN_91_GROUPINGS = new Set(['12', '2,10', '2,5,5', '2,3,3,4']);
const DATE_LIKE_GROUPINGS = new Set(['4,2,2', '2,2,4', '2,2,2', '1,1,4', '2,1,4', '1,2,4']);

const KEYWORD_RE = /\b(?:phone|ph|mob|mobile|cell|tel|telephone|call|contact|whatsapp|helpline|fax)\b[^0-9A-Za-z]{0,6}$/i;

interface Group {
  digits: string;
  start: number;
  end: number;
}

function splitGroups(text: string, offset: number): Group[] {
  const groups: Group[] = [];
  for (const m of text.matchAll(/\d+/g)) {
    groups.push({ digits: m[0], start: offset + m.index, end: offset + m.index + m[0].length });
  }
  return groups;
}

/** Decide whether a digit sequence (with formatting) is a phone number. */
export function isPhoneNumber(raw: string, hasKeywordContext: boolean): boolean {
  const trimmed = raw.trim();
  const explicitPlus = trimmed.startsWith('+');
  const explicit00 = !explicitPlus && trimmed.startsWith('00');
  const digits = trimmed.replace(/\D/g, '');
  const grouping = (trimmed.match(/\d+/g) ?? []).map((g) => g.length).join(',');
  // Unbalanced parentheses are suspicious ("(1234" from a table cell).
  const opens = (trimmed.match(/\(/g) ?? []).length;
  const closes = (trimmed.match(/\)/g) ?? []).length;
  if (opens !== closes) return false;

  if (explicitPlus || explicit00) {
    const national = explicit00 ? digits.slice(2) : digits;
    if (national.startsWith('91')) return national.length === 12;
    if (explicit00) return national.length >= 10 && national.length <= 15;
    return national.length >= 8 && national.length <= 15;
  }
  if (digits.length === 10 && /^[6-9]/.test(digits) && INDIAN_10_GROUPINGS.has(grouping)) return true;
  if (digits.length === 11 && /^0[6-9]/.test(digits) && INDIAN_0_GROUPINGS.has(grouping)) return true;
  if (digits.length === 12 && /^91[6-9]/.test(digits) && INDIAN_91_GROUPINGS.has(grouping)) return true;
  if (/^\(\d{3}\) ?\d{3}[ -]\d{4}$/.test(trimmed)) return true;
  if (hasKeywordContext && digits.length >= 7 && digits.length <= 13 && !DATE_LIKE_GROUPINGS.has(grouping)) {
    return true;
  }
  return false;
}

/** Find phone numbers in plain text. */
export function findPhoneNumbers(text: string): TextMatch[] {
  const results: TextMatch[] = [];
  for (const m of text.matchAll(CANDIDATE_RE)) {
    const candidate = m[0];
    const candStart = m.index;
    // Reject if digits continue right after (e.g. letters glued to digits).
    const after = text[candStart + candidate.length] ?? '';
    if (/[A-Za-z0-9@]/.test(after)) continue;

    // Try the whole candidate first, then sub-windows of digit groups so a
    // phone number next to other numbers is still found.
    const prefixMatch = /^(?:\+ ?|00)/.exec(candidate);
    const groups = splitGroups(candidate, candStart);
    let i = 0;
    while (i < groups.length) {
      let found: TextMatch | null = null;
      for (let j = groups.length - 1; j >= i; j--) {
        const startsWithPrefix = i === 0 && prefixMatch !== null;
        const winStart = startsWithPrefix ? candStart : groups[i].start;
        let winEnd = groups[j].end;
        // Include a closing parenthesis that belongs to the window.
        if (text[winEnd] === ')' && text.slice(winStart, winEnd).includes('(')) winEnd += 1;
        let winStartAdj = winStart;
        if (!startsWithPrefix && text[winStart - 1] === '(') winStartAdj -= 1;
        const raw = text.slice(winStartAdj, winEnd);
        const before = text.slice(Math.max(0, winStartAdj - 24), winStartAdj);
        if (isPhoneNumber(raw, KEYWORD_RE.test(before))) {
          found = { start: winStartAdj, end: winEnd, value: raw };
          i = j + 1;
          break;
        }
      }
      if (found) results.push(found);
      else i += 1;
    }
  }
  return results;
}

export function detectPhoneNumbers(ocr: OcrResult): Detection[] {
  const detections: Detection[] = [];
  for (const line of buildLineIndex(ocr)) {
    for (const m of findPhoneNumbers(line.text)) {
      const mapped = mapRangeToRect(ocr, line, m.start, m.end);
      if (!mapped) continue;
      detections.push({
        category: 'phone',
        rect: padDetection(mapped.rect),
        maskedSnippet: maskPhone(m.value),
        ocrConfidence: mapped.ocrConfidence,
      });
    }
  }
  return detections;
}
