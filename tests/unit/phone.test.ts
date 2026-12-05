import { describe, expect, it } from 'vitest';
import { maskPhone } from '../../src/detect/mask';
import { detectPhoneNumbers, findPhoneNumbers, isPhoneNumber } from '../../src/detect/phone';
import { makeOcr } from './helpers';

const values = (t: string) => findPhoneNumbers(t).map((m) => m.value);

describe('findPhoneNumbers – Indian mobile numbers', () => {
  it.each([
    ['+91 98765 43210'],
    ['+91-98765-43210'],
    ['+919876543210'],
    ['+91 (98765) 43210'],
    ['+ 91 98765 43210'],
    ['0091 98765 43210'],
    ['98765 43210'],
    ['9876543210'],
    ['987-654-3210'],
    ['(987) 654 3210'],
    ['098765 43210'],
    ['919876543210'],
  ])('detects %s', (phone) => {
    expect(values(`Call ${phone} now`)).toEqual([phone]);
  });
});

describe('findPhoneNumbers – international (conservative)', () => {
  it('accepts explicit + country codes', () => {
    expect(values('UK +44 20 7946 0958')).toEqual(['+44 20 7946 0958']);
    expect(values('US +1 (555) 010-0199')).toEqual(['+1 (555) 010-0199']);
  });
  it('accepts NANP parenthesised format', () => {
    expect(values('Office (555) 010-0199')).toEqual(['(555) 010-0199']);
  });
});

describe('findPhoneNumbers – avoids ordinary numbers', () => {
  it.each([
    ['Order 1234567890 shipped'], // 10 digits but starts with 1
    ['Total 54321'],
    ['Date 2024-01-15'],
    ['Card 4111 1111 1111 1111'],
    ['Invoice 98765432'],
    ['Version 9.876.543.210'],
    ['ID-9876543210'],
    ['abc9876543210'],
    ['Account 9876 5432 10'], // odd grouping
    ['Year 2025 and 2026'],
  ])('ignores "%s"', (text) => {
    expect(values(text)).toEqual([]);
  });

  it('uses keyword context for other lengths', () => {
    expect(values('Tel: 2345 6789')).toEqual(['2345 6789']);
    expect(values('Ref: 2345 6789')).toEqual([]);
    // dates are not phones even after a keyword
    expect(values('Call 2024-01-15')).toEqual([]);
  });

  it('finds a phone next to other numbers', () => {
    expect(values('Mobile 98765 43210 2024')).toEqual(['98765 43210']);
  });
});

describe('isPhoneNumber', () => {
  it('requires +91 numbers to have 10 national digits', () => {
    expect(isPhoneNumber('+91 98765 4321', false)).toBe(false);
    expect(isPhoneNumber('+91 98765 43210', false)).toBe(true);
  });
  it('rejects unbalanced parentheses', () => {
    expect(isPhoneNumber('(98765 43210', false)).toBe(false);
  });
});

describe('detectPhoneNumbers', () => {
  it('maps a number split across three OCR tokens to one box', () => {
    const ocr = makeOcr([['Phone:', '+91', '98765', '43210']]);
    const [d] = detectPhoneNumbers(ocr);
    expect(d.category).toBe('phone');
    const first = ocr.words[1].bbox;
    const last = ocr.words[3].bbox;
    expect(d.rect.x).toBeLessThanOrEqual(first.x);
    expect(d.rect.x + d.rect.width).toBeGreaterThanOrEqual(last.x + last.width);
    // Does not extend over the "Phone:" label (beyond bounded padding).
    const label = ocr.words[0].bbox;
    expect(d.rect.x).toBeGreaterThan(label.x + label.width - 9);
    expect(d.maskedSnippet).toBe('+91 ••••• •••10');
    expect(d.ocrConfidence).toBe(90);
  });
});

describe('maskPhone', () => {
  it('keeps only the country code and last two digits', () => {
    expect(maskPhone('98765 43210')).toBe('••••• •••10');
    expect(maskPhone('+44 20 7946 0958')).toBe('+44 •• •••• ••58');
  });
});
