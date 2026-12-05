/** Pure helpers for validating uploaded image files. */

export type ImageKind = 'png' | 'jpeg';

export const ACCEPTED_MIME_TYPES = ['image/png', 'image/jpeg'] as const;
export const ACCEPTED_EXTENSIONS = ['.png', '.jpg', '.jpeg'] as const;
export const ACCEPT_ATTRIBUTE = [...ACCEPTED_MIME_TYPES, ...ACCEPTED_EXTENSIONS].join(',');

export type ImageErrorCode = 'unsupported' | 'too-large' | 'too-many-pixels' | 'corrupt' | 'empty';

export class ImageValidationError extends Error {
  readonly code: ImageErrorCode;
  constructor(message: string, code: ImageErrorCode) {
    super(message);
    this.name = 'ImageValidationError';
    this.code = code;
  }
}

/** Identify PNG/JPEG from magic bytes. Returns null for anything else. */
export function sniffImageKind(bytes: Uint8Array): ImageKind | null {
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((b, i) => bytes[i] === b)) return 'png';
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'jpeg';
  return null;
}

export function hasAcceptedExtension(name: string): boolean {
  const lower = name.toLowerCase();
  return ACCEPTED_EXTENSIONS.some((ext) => lower.endsWith(ext));
}

/**
 * Read width/height from the file header without decoding pixels, so huge
 * images can be rejected before the browser allocates memory for them.
 * Returns null when the header cannot be parsed (decoding then decides).
 * Note: for JPEGs these are pre-EXIF-rotation dimensions; the pixel count is
 * the same either way, which is all the limit check needs.
 */
export function readHeaderDimensions(
  bytes: Uint8Array,
  kind: ImageKind,
): { width: number; height: number } | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (kind === 'png') {
    // IHDR is always the first chunk: signature(8) length(4) type(4) width(4) height(4)
    if (bytes.length < 24) return null;
    const type = String.fromCharCode(bytes[12], bytes[13], bytes[14], bytes[15]);
    if (type !== 'IHDR') return null;
    return { width: view.getUint32(16), height: view.getUint32(20) };
  }
  // JPEG: walk segment markers until a Start Of Frame marker.
  let offset = 2;
  while (offset + 4 <= bytes.length) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1];
    if (marker === 0xff) {
      offset += 1;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      offset += 2; // standalone markers without a length field
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null; // EOI / SOS before SOF
    const length = view.getUint16(offset + 2);
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      if (offset + 9 > bytes.length) return null;
      return { height: view.getUint16(offset + 5), width: view.getUint16(offset + 7) };
    }
    offset += 2 + length;
  }
  return null;
}

/** Turn an uploaded filename into a safe "{base}_cleaned.png" name. */
export function cleanedFileName(originalName: string): string {
  const withoutPath = originalName.split(/[\\/]/).pop() ?? '';
  const base = withoutPath.replace(/\.[^.]*$/, '');
  const safe = base
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '') // drop combining accents (é → e)
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[._-]+|[._-]+$/g, '')
    .slice(0, 80);
  return `${safe || 'image'}_cleaned.png`;
}
