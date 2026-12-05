import type { Tool } from './EditorCanvas';

interface Props {
  tool: Tool;
  onTool: (t: Tool) => void;
  zoom: number;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onFit: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onRemoveAll: () => void;
  hasRegions: boolean;
  coverColor: string;
  onCoverColor: (c: string) => void;
  onPreview: () => void;
  onDownload: () => void;
  onReplace: () => void;
  onClear: () => void;
  exporting: boolean;
  editingDisabled: boolean;
  isMac: boolean;
}

const TOOLS: { id: Tool; label: string; hint: string }[] = [
  { id: 'select', label: 'Select', hint: 'Select, move and resize covers' },
  { id: 'draw', label: 'Draw cover', hint: 'Drag on the image to cover an area' },
  { id: 'pan', label: 'Pan', hint: 'Drag to move around the image' },
];

const COLORS = [
  { value: '#000000', name: 'Black' },
  { value: '#ffffff', name: 'White' },
  { value: '#6b7280', name: 'Grey' },
];

export function Toolbar(p: Props) {
  const mod = p.isMac ? '⌘' : 'Ctrl+';
  return (
    <div className="toolbar" role="toolbar" aria-label="Editor tools">
      <div className="toolbar__group" role="group" aria-label="Tool mode">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={`btn btn--tool ${p.tool === t.id ? 'btn--active' : ''}`}
            aria-pressed={p.tool === t.id}
            title={t.hint}
            onClick={() => p.onTool(t.id)}
            disabled={p.editingDisabled}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="toolbar__group" role="group" aria-label="Zoom">
        <button type="button" className="btn btn--icon" onClick={p.onZoomOut} aria-label="Zoom out" title="Zoom out" disabled={p.editingDisabled}>
          −
        </button>
        <output className="toolbar__zoom" aria-live="off" aria-label="Zoom level" data-testid="zoom-level">
          {Math.round(p.zoom * 100)}%
        </output>
        <button type="button" className="btn btn--icon" onClick={p.onZoomIn} aria-label="Zoom in" title="Zoom in" disabled={p.editingDisabled}>
          +
        </button>
        <button type="button" className="btn" onClick={p.onFit} title="Fit image to screen" disabled={p.editingDisabled}>
          Fit
        </button>
      </div>

      <div className="toolbar__group" role="group" aria-label="History">
        <button type="button" className="btn" onClick={p.onUndo} disabled={!p.canUndo || p.editingDisabled} title={`Undo (${mod}Z)`}>
          Undo
        </button>
        <button
          type="button"
          className="btn"
          onClick={p.onRedo}
          disabled={!p.canRedo || p.editingDisabled}
          title={p.isMac ? 'Redo (⇧⌘Z)' : 'Redo (Ctrl+Y or Ctrl+Shift+Z)'}
        >
          Redo
        </button>
        <button type="button" className="btn" onClick={p.onRemoveAll} disabled={!p.hasRegions || p.editingDisabled} title="Remove every cover and suggestion">
          Reset
        </button>
      </div>

      <div className="toolbar__group" role="group" aria-label="Cover colour">
        <span className="toolbar__label" id="cover-colour-label">
          Cover
        </span>
        {COLORS.map((c) => (
          <button
            key={c.value}
            type="button"
            className={`swatch ${p.coverColor === c.value ? 'swatch--active' : ''}`}
            aria-pressed={p.coverColor === c.value}
            aria-label={`${c.name} cover`}
            title={`${c.name} cover`}
            onClick={() => p.onCoverColor(c.value)}
            data-color={c.value}
            disabled={p.editingDisabled}
          />
        ))}
        <input
          type="color"
          className="toolbar__color"
          value={p.coverColor}
          aria-label="Custom cover colour"
          onChange={(e) => p.onCoverColor(e.target.value)}
          disabled={p.editingDisabled}
        />
      </div>

      <div className="toolbar__group toolbar__group--end" role="group" aria-label="Output">
        <button type="button" className="btn" onClick={p.onReplace} disabled={p.exporting}>
          Replace image
        </button>
        <button type="button" className="btn btn--danger" onClick={p.onClear} data-testid="clear-image">
          Clear image
        </button>
        <button type="button" className="btn" onClick={p.onPreview} disabled={p.exporting || p.editingDisabled} data-testid="preview-button">
          Preview
        </button>
        <button type="button" className="btn btn--primary" onClick={p.onDownload} disabled={p.exporting} data-testid="download-button">
          {p.exporting ? 'Preparing…' : 'Download PNG'}
        </button>
      </div>
    </div>
  );
}
