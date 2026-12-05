import { describe, expect, it } from 'vitest';
import { detectAccountNumbers, endsWithAccountKeyword, findAccountNumbers } from '../../src/detect/account';
import { detectSensitiveInformation } from '../../src/detect';
import { maskAccount } from '../../src/detect/mask';
import { makeOcr } from './helpers';

// All numbers below are made up.
const values = (t: string, prevLabel = false) => findAccountNumbers(t, prevLabel).map((m) => m.value);

describe('findAccountNumbers – labelled numbers', () => {
  it.each([
    ['Account - 134455656', '134455656'],
    ['Account -134455656', '134455656'],
    ['Account: 134455656', '134455656'],
    ['account 134455656', '134455656'],
    ['Account No: 1234 5678 9012', '1234 5678 9012'],
    ['Account No.: 12345678901', '12345678901'],
    ['Account number 12-3456-7890', '12-3456-7890'],
    ['Account number is 50100123456789', '50100123456789'],
    ['Acct #: 000123456789', '000123456789'],
    ['Acct. 987654321', '987654321'],
    ['Acc. No. 123456789012', '123456789012'],
    ['Acc.No.12345678', '12345678'],
    ['A/c No: 1234 5678 9012', '1234 5678 9012'],
    ['A/C 123456789', '123456789'],
    ['AC No. 123456789', '123456789'],
    ['Savings account 50100123456789', '50100123456789'],
    ['Bank Account Number = 1234-5678-9012-3456', '1234-5678-9012-3456'],
  ])('%s → %s', (text, expected) => {
    expect(values(text)).toEqual([expected]);
  });

  it('accepts partly masked numbers', () => {
    expect(values('Acc. No. XXXXXX5656')).toEqual(['XXXXXX5656']);
    expect(values('Account: XXXX XXXX 5656')).toEqual(['XXXX XXXX 5656']);
    expect(values('A/c ****5656')).toEqual(['****5656']);
  });

  it('finds several on one line', () => {
    expect(values('From account 123456789 to account 987654321')).toEqual(['123456789', '987654321']);
  });
});

describe('findAccountNumbers – ignores numbers that are not account numbers', () => {
  it.each([
    ['Order 134455656 shipped'], // no account keyword
    ['Invoice no: 1234567890'],
    ['Account 1234567'], // too short (7 digits)
    ['Account created on 12 March 2021'], // keyword not directly before the number
    ['My account has 3 items, total 123456789'],
    ['Account ID abc12345678'], // digits glued to letters
    ['Account: XX56'], // masked but too short
    ['AC 123456789'], // bare "ac" (could be air conditioning) needs "no"/"number"
    ['Account user9876543210@example.com'], // part of an email
    ['Accountant 123456789'], // different word
  ])('ignores %s', (text) => {
    expect(values(text)).toEqual([]);
  });

  it('keeps at most 18 digits, dropping whole trailing groups', () => {
    expect(values('Account: 1234 5678 9012 3456 7890')).toEqual(['1234 5678 9012 3456']);
  });
});

describe('label on the previous line', () => {
  it('recognises a line that ends with an account label', () => {
    expect(endsWithAccountKeyword('Account number:')).toBe(true);
    expect(endsWithAccountKeyword('A/c No.')).toBe(true);
    expect(endsWithAccountKeyword('Account -')).toBe(true);
    expect(endsWithAccountKeyword('Account settings')).toBe(false);
  });

  it('accepts a number at the start of the next line only', () => {
    expect(values('134455656', true)).toEqual(['134455656']);
    expect(values(': 1234 5678 9012', true)).toEqual(['1234 5678 9012']);
    expect(values('Order 134455656', true)).toEqual([]);
    expect(values('134455656', false)).toEqual([]);
  });

  it('maps a number below its label to the second line', () => {
    const ocr = makeOcr([['Account', 'number:'], ['134455656']]);
    const [d] = detectAccountNumbers(ocr);
    expect(d.category).toBe('account');
    const numberWord = ocr.words[2].bbox;
    expect(d.rect.y).toBeLessThanOrEqual(numberWord.y);
    expect(d.rect.y + d.rect.height).toBeGreaterThanOrEqual(numberWord.y + numberWord.height);
    expect(d.rect.y).toBeGreaterThan(ocr.words[0].bbox.y + ocr.words[0].bbox.height - 5); // label not covered
  });

  it('ignores a label far above the number', () => {
    const ocr = makeOcr([['Account', 'number:'], ['134455656']], { lineHeight: 20 });
    ocr.lines[1].bbox = { ...ocr.lines[1].bbox, y: 200 };
    expect(detectAccountNumbers(ocr)).toEqual([]);
  });
});

describe('detectAccountNumbers – boxes', () => {
  it('covers only the number, not the label', () => {
    const ocr = makeOcr([['Account', '-', '134455656']]);
    const [d] = detectAccountNumbers(ocr);
    const label = ocr.words[0].bbox;
    const num = ocr.words[2].bbox;
    expect(d.rect.x).toBeGreaterThan(label.x + label.width);
    expect(d.rect.x).toBeLessThanOrEqual(num.x);
    expect(d.rect.x + d.rect.width).toBeGreaterThanOrEqual(num.x + num.width);
    expect(d.maskedSnippet).toBe('•••••5656');
    expect(d.ocrConfidence).toBe(90);
  });

  it('spans a number split into several OCR words', () => {
    const ocr = makeOcr([['A/c', 'No:', '1234', '5678', '9012']]);
    const [d] = detectAccountNumbers(ocr);
    expect(d.rect.x).toBeLessThanOrEqual(ocr.words[2].bbox.x);
    expect(d.rect.x + d.rect.width).toBeGreaterThanOrEqual(ocr.words[4].bbox.x + ocr.words[4].bbox.width);
    expect(d.maskedSnippet).toBe('•••• •••• 9012');
  });
});

describe('detectSensitiveInformation with account numbers', () => {
  it('lists a labelled 10-digit mobile-like number once, as an account number', () => {
    const ocr = makeOcr([['Account:', '9876543210']]);
    const found = detectSensitiveInformation(ocr);
    expect(found.map((f) => f.category)).toEqual(['account']);
  });

  it('still finds phones and emails next to account numbers', () => {
    const ocr = makeOcr([['Phone:', '+91', '98765', '43210'], ['Account', 'No:', '134455656'], ['Email:', 'jane.doe@example.com']]);
    expect(detectSensitiveInformation(ocr).map((f) => f.category)).toEqual(['phone', 'account', 'email']);
  });
});

describe('maskAccount', () => {
  it.each([
    ['134455656', '•••••5656'],
    ['1234 5678 9012', '•••• •••• 9012'],
    ['12-3456-7890', '••-••••-7890'],
    ['XXXXXX5656', '••••••5656'],
    ['****5656', '••••5656'],
  ])('%s → %s', (input, expected) => {
    expect(maskAccount(input)).toBe(expected);
  });
});
