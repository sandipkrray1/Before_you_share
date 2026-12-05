/**
 * Public, build-time configuration. Values come from VITE_* environment
 * variables (see .env.example) and are compiled into the bundle, so they must
 * never contain secrets.
 */
function numberFromEnv(value: string | undefined, fallback: number, min: number): number {
  if (value === undefined || value.trim() === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) && n >= min ? n : fallback;
}

const env = import.meta.env;

export const config = {
  maxFileSizeBytes: Math.round(numberFromEnv(env.VITE_MAX_FILE_SIZE_MB, 10, 0.01) * 1024 * 1024),
  maxImagePixels: Math.round(numberFromEnv(env.VITE_MAX_IMAGE_PIXELS, 40_000_000, 1)),
  ocrMaxDimension: Math.round(numberFromEnv(env.VITE_OCR_MAX_DIMENSION, 4000, 200)),
  defaultCoverColor: /^#[0-9a-fA-F]{6}$/.test(env.VITE_DEFAULT_COVER_COLOR ?? '')
    ? (env.VITE_DEFAULT_COVER_COLOR as string)
    : '#000000',
  /** Only true in the Playwright build (`--mode e2e`). */
  enableTestHooks: env.VITE_ENABLE_TEST_HOOKS === 'true',
  /** Base path for self-hosted OCR assets (copied by scripts/copy-ocr-assets.mjs). */
  ocrAssetBase: `${(env.BASE_URL ?? '/').replace(/\/$/, '')}/ocr`,
} as const;

export function formatBytes(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  return mb >= 1 ? `${Number(mb.toFixed(1))} MB` : `${Math.round(bytes / 1024)} KB`;
}

export function formatPixels(pixels: number): string {
  return `${Number((pixels / 1_000_000).toFixed(1))} megapixels`;
}
