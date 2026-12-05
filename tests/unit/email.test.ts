import { describe, expect, it } from 'vitest';
import { compactForEmail, detectEmails, findEmails } from '../../src/detect/email';
import { maskEmail } from '../../src/detect/mask';
import { buildLineIndex } from '../../src/detect/textIndex';
import { makeOcr } from './helpers';

const values = (t: string) => findEmails(t).map((m) => m.value);

describe('findEmails', () => {
  it('finds common email formats', () => {
    expect(values('Contact: jane.doe@example.com today')).toEqual(['jane.doe@example.com']);
    expect(values('a_b+tag@mail.example.co.in')).toEqual(['a_b+tag@mail.example.co.in']);
    expect(values('first-last99@sub-domain.example.org,')).toEqual(['first-last99@sub-domain.example.org']);
    expect(values('two: x@a.io and y@b.dev')).toEqual(['x@a.io', 'y@b.dev']);
  });

  it('does not include a trailing sentence dot', () => {
    expect(values('Mail test.user@example.com.')).toEqual(['test.user@example.com']);
  });

  it('rejects things that are not emails', () => {
    expect(values('@handle and user@ and @example.com')).toEqual([]);
    expect(values('price 10@20.5')).toEqual([]);
    expect(values('bad..dots@example.com')).toEqual([]);
  });

  it('reports correct offsets', () => {
    const t = 'Email: ab@cd.ef';
    const [m] = findEmails(t);
    expect(t.slice(m.start, m.end)).toBe('ab@cd.ef');
  });
});

describe('compactForEmail (OCR spacing)', () => {
  it('joins spaces around @ and before a dot', () => {
    const ocr = makeOcr([['jane.doe', '@', 'example', '.com']]);
    const [line] = buildLineIndex(ocr);
    expect(compactForEmail(line).text).toBe('jane.doe@example.com');
  });

  it('keeps the space after a sentence-ending dot', () => {
    const ocr = makeOcr([['a@b.com.', 'Next']]);
    const [line] = buildLineIndex(ocr);
    expect(compactForEmail(line).text).toBe('a@b.com. Next');
  });
});

describe('detectEmails', () => {
  it('maps an email split across OCR tokens to one box covering all tokens', () => {
    // "Email:" (6ch) "jane.doe" (8ch) "@" "example.com"
    const ocr = makeOcr([['Email:', 'jane.doe', '@', 'example.com']]);
    const [d] = detectEmails(ocr);
    expect(d.category).toBe('email');
    const first = ocr.words[1].bbox;
    const last = ocr.words[3].bbox;
    // Box (before padding) spans from "jane.doe" to end of "example.com".
    expect(d.rect.x).toBeLessThanOrEqual(first.x);
    expect(d.rect.x).toBeGreaterThan(ocr.words[0].bbox.x + ocr.words[0].bbox.width - 10);
    expect(d.rect.x + d.rect.width).toBeGreaterThanOrEqual(last.x + last.width);
    expect(d.maskedSnippet).toBe('j•••@e•••.com');
  });

  it('covers only the email part of a word glued to a label', () => {
    const ocr = makeOcr([['Email:jane@ex.com']], { charWidth: 10, withChars: true });
    const [d] = detectEmails(ocr);
    const word = ocr.words[0].bbox;
    // "Email:" is 6 chars → email starts at x + 60, minus bounded padding.
    expect(d.rect.x).toBeGreaterThan(word.x + 60 - 9);
    expect(d.rect.x).toBeLessThanOrEqual(word.x + 60);
  });

  it('returns nothing when there is no email', () => {
    expect(detectEmails(makeOcr([['Hello', 'world']]))).toEqual([]);
  });
});

describe('maskEmail', () => {
  it('hides most of the address', () => {
    expect(maskEmail('jane.doe@example.co.in')).toBe('j•••@e•••.co.in');
    expect(maskEmail('jane.doe@example.co.in')).not.toContain('jane');
  });
});
