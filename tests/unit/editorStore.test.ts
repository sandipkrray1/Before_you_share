import { describe, expect, it } from 'vitest';
import { applyScanResults, emptyDoc, mergeOverlappingDetections, type Detection } from '../../src/editor/regions';
import { createHistory, pushHistory, redo, undo } from '../../src/editor/history';
import { editorReducer, initialEditorState, type EditorAction, type EditorState } from '../../src/state/editorStore';

const run = (actions: EditorAction[], start: EditorState = initialEditorState(200, 100)) => actions.reduce(editorReducer, start);
const regions = (s: EditorState) => s.history.present.regions;

const email = (x: number, y = 10): Detection => ({
  category: 'email',
  rect: { x, y, width: 50, height: 12 },
  maskedSnippet: 'a•••@b•••.com',
});

describe('history', () => {
  it('undo/redo walk back and forth; new push clears redo', () => {
    let h = createHistory(1);
    h = pushHistory(h, 2);
    h = pushHistory(h, 3);
    h = undo(h);
    expect(h.present).toBe(2);
    h = redo(h);
    expect(h.present).toBe(3);
    h = undo(undo(h));
    expect(h.present).toBe(1);
    h = pushHistory(h, 4);
    expect(h.future).toEqual([]);
    expect(redo(h).present).toBe(4);
  });

  it('undo at the start is a no-op', () => {
    const h = createHistory('a');
    expect(undo(h)).toBe(h);
  });
});

describe('editorReducer', () => {
  it('adds manual regions clamped to the image and focuses them', () => {
    const s = run([{ type: 'addManual', rect: { x: 180, y: 90, width: 50, height: 50 } }]);
    expect(regions(s)).toHaveLength(1);
    expect(regions(s)[0]).toMatchObject({ source: 'manual', category: 'manual', selected: true, rect: { x: 180, y: 90, width: 20, height: 10 } });
    expect(s.focusedId).toBe(regions(s)[0].id);
  });

  it('undoes and redoes add, move, select and remove', () => {
    let s = run([{ type: 'addManual', rect: { x: 10, y: 10, width: 20, height: 20 } }]);
    const id = regions(s)[0].id;
    s = run(
      [
        { type: 'updateRect', id, rect: { x: 40, y: 10, width: 20, height: 20 } },
        { type: 'setSelected', ids: [id], selected: false },
        { type: 'remove', id },
      ],
      s,
    );
    expect(regions(s)).toHaveLength(0);
    expect(s.focusedId).toBe(null);
    s = editorReducer(s, { type: 'undo' });
    expect(regions(s)[0]).toMatchObject({ selected: false, rect: { x: 40 } });
    s = editorReducer(s, { type: 'undo' });
    expect(regions(s)[0].selected).toBe(true);
    s = editorReducer(s, { type: 'undo' });
    expect(regions(s)[0].rect.x).toBe(10);
    s = editorReducer(s, { type: 'redo' });
    expect(regions(s)[0].rect.x).toBe(40);
  });

  it('does not record no-op changes', () => {
    let s = run([{ type: 'addManual', rect: { x: 10, y: 10, width: 20, height: 20 } }]);
    const id = regions(s)[0].id;
    const before = s.history.past.length;
    s = run([{ type: 'updateRect', id, rect: { x: 10, y: 10, width: 20, height: 20 } }, { type: 'setSelected', ids: [id], selected: true }], s);
    expect(s.history.past.length).toBe(before);
  });

  it('reset removes everything and is undoable', () => {
    let s = run([
      { type: 'addManual', rect: { x: 10, y: 10, width: 20, height: 20 } },
      { type: 'applyScan', detections: [email(100)] },
      { type: 'reset' },
    ]);
    expect(regions(s)).toHaveLength(0);
    s = editorReducer(s, { type: 'undo' });
    expect(regions(s)).toHaveLength(2);
  });
});

describe('rescan behaviour', () => {
  it('does not duplicate findings and keeps manual regions and user choices', () => {
    let s = run([
      { type: 'addManual', rect: { x: 0, y: 50, width: 30, height: 30 } },
      { type: 'applyScan', detections: [email(10), email(100)] },
    ]);
    const autoIds = regions(s).filter((r) => r.source === 'automatic').map((r) => r.id);
    s = editorReducer(s, { type: 'setSelected', ids: [autoIds[0]], selected: false });
    s = editorReducer(s, { type: 'applyScan', detections: [email(11), email(101)] });
    const r = regions(s);
    expect(r.filter((x) => x.source === 'manual')).toHaveLength(1);
    const auto = r.filter((x) => x.source === 'automatic');
    expect(auto).toHaveLength(2);
    expect(auto.map((a) => a.id)).toEqual(autoIds);
    expect(auto[0].selected).toBe(false); // user's deselection kept
    expect(auto[1].selected).toBe(true);
  });

  it('does not bring back findings the user removed', () => {
    let s = run([{ type: 'applyScan', detections: [email(10), email(100)] }]);
    const first = regions(s)[0].id;
    s = editorReducer(s, { type: 'remove', id: first });
    s = editorReducer(s, { type: 'applyScan', detections: [email(10), email(100)] });
    expect(regions(s)).toHaveLength(1);
    expect(regions(s)[0].rect.x).toBe(100);
  });

  it('drops previous automatic findings that are no longer detected', () => {
    const doc = applyScanResults(emptyDoc, [email(10), email(100)], 200, 100);
    const next = applyScanResults(doc, [email(100)], 200, 100);
    expect(next.regions).toHaveLength(1);
  });
});

describe('mergeOverlappingDetections', () => {
  it('merges overlapping detections of the same category', () => {
    const merged = mergeOverlappingDetections([email(10), email(15), email(150)]);
    expect(merged).toHaveLength(2);
    expect(merged[0].rect).toEqual({ x: 10, y: 10, width: 55, height: 12 });
  });

  it('keeps different categories separate', () => {
    const phone: Detection = { ...email(10), category: 'phone' };
    expect(mergeOverlappingDetections([email(10), phone])).toHaveLength(2);
  });
});
