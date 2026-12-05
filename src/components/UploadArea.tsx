import { useId, useRef, useState } from 'react';
import { config, formatBytes, formatPixels } from '../config';
import { ACCEPT_ATTRIBUTE } from '../image/validate';

interface Props {
  onFile: (file: File) => void;
  busy: boolean;
}

export function UploadArea({ onFile, busy }: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragOver, setDragOver] = useState(false);
  const hintId = useId();

  return (
    <section
      className={`upload ${dragOver ? 'upload--over' : ''}`}
      aria-label="Upload an image"
      data-testid="upload-area"
      onDragOver={(e) => {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const file = e.dataTransfer.files[0];
        if (file && !busy) onFile(file);
      }}
    >
      <svg className="upload__icon" viewBox="0 0 48 48" aria-hidden="true">
        <rect x="6" y="10" width="36" height="28" rx="4" fill="none" stroke="currentColor" strokeWidth="2.5" />
        <rect x="12" y="17" width="16" height="4" rx="1" fill="currentColor" />
        <rect x="12" y="25" width="24" height="4" rx="1" fill="currentColor" opacity="0.4" />
      </svg>
      <p className="upload__title">Drag and drop a screenshot here</p>
      <p className="upload__or">or</p>
      <button type="button" className="btn btn--primary" onClick={() => inputRef.current?.click()} disabled={busy} aria-describedby={hintId}>
        {busy ? 'Opening image…' : 'Choose an image'}
      </button>
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPT_ATTRIBUTE}
        className="visually-hidden"
        data-testid="file-input"
        aria-label="Choose an image file"
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
      <p id={hintId} className="upload__hint">
        PNG, JPG or JPEG · up to {formatBytes(config.maxFileSizeBytes)} · up to {formatPixels(config.maxImagePixels)}. You can also paste an
        image.
      </p>
    </section>
  );
}
