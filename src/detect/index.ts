import { mergeOverlappingDetections, type Detection } from '../editor/regions';
import type { OcrResult } from '../ocr/types';
import { detectAccountNumbers } from './account';
import { detectEmails } from './email';
import { detectPhoneNumbers } from './phone';

/**
 * Run all detectors over an OCR result. Returns "possible sensitive
 * information" — detection is heuristic and can miss or misclassify text.
 */
export function detectSensitiveInformation(ocr: OcrResult): Detection[] {
  const emails = detectEmails(ocr);
  const accounts = detectAccountNumbers(ocr).filter((a) => !emails.some((e) => overlaps(e.rect, a.rect)));
  // Digits inside an email (e.g. "user9876543210@x.com") are not reported again
  // as a phone, and a number labelled as an account is not also listed as a phone.
  const phones = detectPhoneNumbers(ocr).filter(
    (p) => !emails.some((e) => contains(e.rect, p.rect)) && !accounts.some((a) => overlaps(a.rect, p.rect)),
  );
  return mergeOverlappingDetections([...emails, ...phones, ...accounts]).sort(
    (a, b) => a.rect.y - b.rect.y || a.rect.x - b.rect.x,
  );
}

function contains(outer: Detection['rect'], inner: Detection['rect']): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.width <= outer.x + outer.width &&
    inner.y + inner.height <= outer.y + outer.height
  );
}

function overlaps(a: Detection['rect'], b: Detection['rect']): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
