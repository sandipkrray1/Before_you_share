import { config, formatBytes, formatPixels } from '../config';
import {
  ImageValidationError,
  hasAcceptedExtension,
  readHeaderDimensions,
  sniffImageKind,
  type ImageKind,
} from './validate';

/**
 * A decoded image in its canonical orientation. All region coordinates in the
 * app are expressed in this image's pixel space (0..width, 0..height).
 */
export interface LoadedImage {
  bitmap: ImageBitmap;
  width: number;
  height: number;
  fileName: string;
  kind: ImageKind;
}

export interface LoadLimits {
  maxFileSizeBytes: number;
  maxImagePixels: number;
}

const defaultLimits: LoadLimits = {
  maxFileSizeBytes: config.maxFileSizeBytes,
  maxImagePixels: config.maxImagePixels,
};

const CORRUPT_MESSAGE = 'This image appears to be damaged and cannot be opened. Try another PNG or JPG file.';

function tooManyPixels(width: number, height: number, limit: number): ImageValidationError {
  return new ImageValidationError(
    `This image is ${width} × ${height} pixels (${formatPixels(width * height)}), which is over the ${formatPixels(limit)} limit. Try a smaller image.`,
    'too-many-pixels',
  );
}

/**
 * Validate and decode an uploaded file.
 * - Checks size, extension/MIME, magic bytes and header dimensions.
 * - Decodes with EXIF orientation applied ("from-image"), so width/height are
 *   the dimensions as displayed. These become the canonical coordinates and
 *   the export dimensions.
 */
export async function loadImageFile(file: File, limits: LoadLimits = defaultLimits): Promise<LoadedImage> {
  if (file.size === 0) {
    throw new ImageValidationError('This file is empty. Choose a PNG or JPG image.', 'empty');
  }
  if (file.size > limits.maxFileSizeBytes) {
    throw new ImageValidationError(
      `This file is ${formatBytes(file.size)}. The maximum size is ${formatBytes(limits.maxFileSizeBytes)}.`,
      'too-large',
    );
  }
  const mimeOk = file.type === 'image/png' || file.type === 'image/jpeg';
  if (!mimeOk && !hasAcceptedExtension(file.name)) {
    throw new ImageValidationError('Unsupported file type. Choose a PNG, JPG or JPEG image.', 'unsupported');
  }

  const head = new Uint8Array(await file.slice(0, 256 * 1024).arrayBuffer());
  const kind = sniffImageKind(head);
  if (!kind) {
    throw new ImageValidationError(
      'This file is not a valid PNG or JPEG image. Choose a PNG, JPG or JPEG image.',
      'unsupported',
    );
  }
  const header = readHeaderDimensions(head, kind);
  if (header) {
    if (header.width === 0 || header.height === 0) {
      throw new ImageValidationError(CORRUPT_MESSAGE, 'corrupt');
    }
    if (header.width * header.height > limits.maxImagePixels) {
      throw tooManyPixels(header.width, header.height, limits.maxImagePixels);
    }
  }

  let bitmap: ImageBitmap;
  try {
    bitmap = await decode(file);
  } catch {
    throw new ImageValidationError(CORRUPT_MESSAGE, 'corrupt');
  }
  if (bitmap.width === 0 || bitmap.height === 0) {
    bitmap.close();
    throw new ImageValidationError(CORRUPT_MESSAGE, 'corrupt');
  }
  if (bitmap.width * bitmap.height > limits.maxImagePixels) {
    const { width, height } = bitmap;
    bitmap.close();
    throw tooManyPixels(width, height, limits.maxImagePixels);
  }
  return { bitmap, width: bitmap.width, height: bitmap.height, fileName: file.name, kind };
}

async function decode(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch (err) {
    // Some older browsers reject the options bag; fall back to <img>, which
    // applies EXIF orientation by default (CSS image-orientation: from-image).
    if (!(err instanceof TypeError)) throw err;
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = 'async';
      img.src = url;
      await img.decode();
      return await createImageBitmap(img);
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}
