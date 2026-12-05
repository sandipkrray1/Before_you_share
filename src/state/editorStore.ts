import type { Rect } from '../editor/geometry';
import { canRedo, canUndo, createHistory, pushHistory, redo, undo, type History } from '../editor/history';
import {
  addManualRegion,
  applyScanResults,
  emptyDoc,
  removeRegion,
  resetDoc,
  setRegionsSelected,
  updateRegionRect,
  type Detection,
  type EditorDoc,
} from '../editor/regions';

/** Editor state: undoable document plus non-undoable UI focus. */
export interface EditorState {
  history: History<EditorDoc>;
  focusedId: string | null;
  imageWidth: number;
  imageHeight: number;
}

export type EditorAction =
  | { type: 'load'; imageWidth: number; imageHeight: number }
  | { type: 'addManual'; rect: Rect }
  | { type: 'updateRect'; id: string; rect: Rect }
  | { type: 'remove'; id: string }
  | { type: 'setSelected'; ids: string[] | 'all'; selected: boolean }
  | { type: 'applyScan'; detections: Detection[] }
  | { type: 'reset' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'focus'; id: string | null };

export function initialEditorState(imageWidth = 0, imageHeight = 0): EditorState {
  return { history: createHistory(emptyDoc), focusedId: null, imageWidth, imageHeight };
}

function commit(state: EditorState, doc: EditorDoc, focusedId = state.focusedId): EditorState {
  const history = pushHistory(state.history, doc);
  return withValidFocus({ ...state, history, focusedId });
}

function withValidFocus(state: EditorState): EditorState {
  if (state.focusedId && !state.history.present.regions.some((r) => r.id === state.focusedId)) {
    return { ...state, focusedId: null };
  }
  return state;
}

export function editorReducer(state: EditorState, action: EditorAction): EditorState {
  const doc = state.history.present;
  const { imageWidth: w, imageHeight: h } = state;
  switch (action.type) {
    case 'load':
      return initialEditorState(action.imageWidth, action.imageHeight);
    case 'addManual': {
      const result = addManualRegion(doc, action.rect, w, h);
      return commit(state, result.doc, result.id);
    }
    case 'updateRect': {
      const current = doc.regions.find((r) => r.id === action.id);
      if (!current) return state;
      const next = updateRegionRect(doc, action.id, action.rect, w, h);
      const updated = next.regions.find((r) => r.id === action.id)!;
      const same =
        updated.rect.x === current.rect.x &&
        updated.rect.y === current.rect.y &&
        updated.rect.width === current.rect.width &&
        updated.rect.height === current.rect.height;
      return same ? state : commit(state, next);
    }
    case 'remove':
      if (!doc.regions.some((r) => r.id === action.id)) return state;
      return commit(state, removeRegion(doc, action.id));
    case 'setSelected': {
      const next = setRegionsSelected(doc, action.ids, action.selected);
      const changed = next.regions.some((r, i) => r !== doc.regions[i]);
      return changed ? commit(state, next) : state;
    }
    case 'applyScan':
      return commit(state, applyScanResults(doc, action.detections, w, h));
    case 'reset':
      if (doc.regions.length === 0 && doc.rejected.length === 0) return state;
      return commit(state, resetDoc(), null);
    case 'undo':
      return withValidFocus({ ...state, history: undo(state.history) });
    case 'redo':
      return withValidFocus({ ...state, history: redo(state.history) });
    case 'focus':
      return { ...state, focusedId: action.id };
  }
}

export const selectCanUndo = (s: EditorState) => canUndo(s.history);
export const selectCanRedo = (s: EditorState) => canRedo(s.history);
