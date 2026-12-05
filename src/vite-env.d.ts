/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_MAX_FILE_SIZE_MB?: string;
  readonly VITE_MAX_IMAGE_PIXELS?: string;
  readonly VITE_OCR_MAX_DIMENSION?: string;
  readonly VITE_DEFAULT_COVER_COLOR?: string;
  readonly VITE_ENABLE_TEST_HOOKS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** App version from package.json, injected at build time. */
declare const __APP_VERSION__: string;
