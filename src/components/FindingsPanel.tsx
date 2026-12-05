import { useEffect, useRef } from 'react';
import { CATEGORY_LABELS, type Region } from '../editor/regions';
import type { EditorAction } from '../state/editorStore';

interface Props {
  regions: Region[];
  focusedId: string | null;
  dispatch: (a: EditorAction) => void;
  disabled: boolean;
  scanned: boolean;
  scanning: boolean;
  /** Highlight a cover and bring it into view in the editor. */
  onShow: (region: Region) => void;
}

export function FindingsPanel({ regions, focusedId, dispatch, disabled, scanned, scanning, onShow }: Props) {
  const automatic = regions.filter((r) => r.source === 'automatic');
  const manual = regions.filter((r) => r.source === 'manual');
  const selectedCount = regions.filter((r) => r.selected).length;

  return (
    <aside className="panel" aria-label="Areas to cover" data-testid="findings-panel">
      <div className="panel__header">
        <h2 className="panel__title">Areas to cover</h2>
        <p className="panel__count" aria-live="polite">
          {selectedCount} of {regions.length} selected
        </p>
      </div>
      <div className="panel__bulk">
        <button
          type="button"
          className="btn btn--small"
          onClick={() => dispatch({ type: 'setSelected', ids: 'all', selected: true })}
          disabled={disabled || regions.length === 0 || selectedCount === regions.length}
        >
          Select all
        </button>
        <button
          type="button"
          className="btn btn--small"
          onClick={() => dispatch({ type: 'setSelected', ids: 'all', selected: false })}
          disabled={disabled || selectedCount === 0}
        >
          Deselect all
        </button>
      </div>

      <section aria-labelledby="auto-heading" className="panel__section">
        <h3 id="auto-heading" className="panel__subtitle">
          Possible sensitive information
        </h3>
        {automatic.length > 0 ? (
          <ul className="finding-list" data-testid="auto-findings">
            {automatic.map((r) => (
              <FindingItem key={r.id} region={r} focused={r.id === focusedId} dispatch={dispatch} onShow={onShow} disabled={disabled} />
            ))}
          </ul>
        ) : scanned && !scanning ? (
          <p className="panel__empty" data-testid="no-matches">
            No automatic matches found. Review the image and cover anything private manually.
          </p>
        ) : (
          <p className="panel__empty">
            {scanning ? 'Scanning…' : 'Use “Scan image” to look for email addresses, phone numbers and account numbers.'}
          </p>
        )}
        {automatic.length > 0 && (
          <p className="panel__note">Automatic detection may miss details or mark text that is not private. Review each item.</p>
        )}
      </section>

      <section aria-labelledby="manual-heading" className="panel__section">
        <h3 id="manual-heading" className="panel__subtitle">
          Manual covers
        </h3>
        {manual.length > 0 ? (
          <ul className="finding-list" data-testid="manual-findings">
            {manual.map((r, i) => (
              <FindingItem key={r.id} region={r} index={i + 1} focused={r.id === focusedId} dispatch={dispatch} onShow={onShow} disabled={disabled} />
            ))}
          </ul>
        ) : (
          <p className="panel__empty">Choose “Draw cover” and drag over anything else you want hidden.</p>
        )}
      </section>
    </aside>
  );
}

function FindingItem({
  region,
  index,
  focused,
  dispatch,
  onShow,
  disabled,
}: {
  region: Region;
  index?: number;
  focused: boolean;
  dispatch: (a: EditorAction) => void;
  onShow: (region: Region) => void;
  disabled: boolean;
}) {
  const itemRef = useRef<HTMLLIElement>(null);
  // Keep the highlighted cover visible in the list (e.g. after clicking it on
  // the image). Only the panel's own scroll area moves, never the page.
  useEffect(() => {
    const li = itemRef.current;
    const box = li?.closest<HTMLElement>('.panel');
    if (!focused || !li || !box || box.scrollHeight <= box.clientHeight) return;
    const item = li.getBoundingClientRect();
    const area = box.getBoundingClientRect();
    if (item.top < area.top) box.scrollTop -= area.top - item.top + 8;
    else if (item.bottom > area.bottom) box.scrollTop += item.bottom - area.bottom + 8;
  }, [focused]);
  const title =
    region.source === 'manual'
      ? `Manual cover ${index ?? ''}`.trim()
      : `${CATEGORY_LABELS[region.category]}: ${region.maskedSnippet ?? ''}`;
  const checkboxId = `cover-${region.id}`;
  const { width, height } = region.rect;
  return (
    <li
      ref={itemRef}
      className={`finding ${region.selected ? 'finding--selected' : 'finding--deselected'} ${focused ? 'finding--focused' : ''}`}
      data-testid="finding"
      data-focused={focused}
      data-category={region.category}
      data-selected={region.selected}
      data-rect={`${region.rect.x},${region.rect.y},${region.rect.width},${region.rect.height}`}
    >
      <input
        id={checkboxId}
        type="checkbox"
        className="finding__checkbox"
        checked={region.selected}
        disabled={disabled}
        onChange={(e) => dispatch({ type: 'setSelected', ids: [region.id], selected: e.target.checked })}
      />
      <div className="finding__body">
        <label htmlFor={checkboxId} className="finding__label">
          <span className="finding__category">{region.source === 'manual' ? 'Manual cover' : CATEGORY_LABELS[region.category]}</span>
          {region.maskedSnippet && <span className="finding__snippet">{region.maskedSnippet}</span>}
          {region.source === 'manual' && <span className="finding__snippet">{index !== undefined ? `#${index} · ` : ''}{Math.round(width)} × {Math.round(height)} px</span>}
        </label>
        <span className="finding__state">
          <span aria-hidden="true">{region.selected ? '■' : '□'}</span> {region.selected ? 'Will be covered' : 'Not covered'}
        </span>
        {region.ocrConfidence !== undefined && (
          <span className="finding__confidence" title="How sure the text reader was about these characters. It does not measure whether the text is sensitive.">
            OCR text confidence: {Math.round(region.ocrConfidence)}%
          </span>
        )}
      </div>
      <div className="finding__actions">
        <button
          type="button"
          className="btn btn--small btn--ghost"
          aria-pressed={focused}
          aria-label={`Show ${title} in the editor`}
          onClick={() => (focused ? dispatch({ type: 'focus', id: null }) : onShow(region))}
          disabled={disabled}
        >
          {focused ? 'Shown' : 'Show'}
        </button>
        <button
          type="button"
          className="btn btn--small btn--danger"
          aria-label={`Remove ${title}`}
          onClick={() => dispatch({ type: 'remove', id: region.id })}
          disabled={disabled}
        >
          Remove
        </button>
      </div>
    </li>
  );
}
