import { useLayoutEffect, useRef } from 'react';

interface Props {
  url: string;
  width: number;
  height: number;
  fileName: string;
  selectedCount: number;
  exporting: boolean;
  onDownload: () => void;
  onClose: () => void;
}

/** Modal preview of the flattened, cleaned image (exactly what will be downloaded). */
export function PreviewDialog({ url, width, height, fileName, selectedCount, exporting, onDownload, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null);

  // Layout effect: its cleanup runs before React removes the <dialog>, and
  // focus is put back explicitly because a removed dialog cannot restore it.
  useLayoutEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    if (dialog && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
      if (previous?.isConnected) previous.focus();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className="preview"
      aria-labelledby="preview-title"
      data-testid="preview-dialog"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <div className="preview__header">
        <h2 id="preview-title">Preview cleaned image</h2>
        <button type="button" className="btn btn--small" onClick={onClose}>
          Close preview
        </button>
      </div>
      <p className="preview__reminder" role="note">
        Check the preview before sharing. Automatic detection may miss details.
      </p>
      {selectedCount === 0 && (
        <p className="notice notice--warning" data-testid="no-cover-warning">
          No areas are selected for covering. The downloaded image will contain no covering.
        </p>
      )}
      <div className="preview__frame">
        <img src={url} width={width} height={height} alt={`Cleaned image preview with ${selectedCount} area${selectedCount === 1 ? '' : 's'} covered`} data-testid="preview-image" />
      </div>
      <div className="preview__footer">
        <span className="preview__meta">
          {fileName} · {width} × {height} px · PNG
        </span>
        <button type="button" className="btn btn--primary" onClick={onDownload} disabled={exporting} data-testid="preview-download">
          {exporting ? 'Preparing download…' : 'Download PNG'}
        </button>
      </div>
    </dialog>
  );
}
