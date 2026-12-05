import { normalizeRegionRect, overlapOfSmaller, rectIoU, type Rect } from './geometry';

export type RegionSource = 'manual' | 'automatic';
export type RegionCategory = 'manual' | 'email' | 'phone' | 'account';

export const CATEGORY_LABELS: Record<RegionCategory, string> = {
  manual: 'Manual cover',
  email: 'Email address',
  phone: 'Phone number',
  account: 'Account number',
};

/** A rectangular area that may be covered. Coordinates are canonical image pixels. */
export interface Region {
  id: string;
  source: RegionSource;
  category: RegionCategory;
  rect: Rect;
  /** Whether this region will be covered in the preview/export. */
  selected: boolean;
  /** Partially masked text for display (never the raw recognised text). */
  maskedSnippet?: string;
  /** Mean OCR word confidence (0–100) for the matched text, if available. */
  ocrConfidence?: number;
}

/** A detection produced by the sensitive-information detectors. */
export interface Detection {
  category: Exclude<RegionCategory, 'manual'>;
  rect: Rect;
  maskedSnippet: string;
  ocrConfidence?: number;
}

/** Area of an automatic finding the user removed; used to suppress it on rescan. */
export interface RejectedFinding {
  category: Region['category'];
  rect: Rect;
}

/** The undoable editor document. */
export interface EditorDoc {
  regions: Region[];
  rejected: RejectedFinding[];
}

export const emptyDoc: EditorDoc = { regions: [], rejected: [] };

let idCounter = 0;
export function newRegionId(prefix: string): string {
  idCounter += 1;
  const random =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}-${idCounter}-${random}`;
}

/** Two findings are treated as the same if they overlap strongly. */
export const SAME_FINDING_IOU = 0.5;

export function addManualRegion(doc: EditorDoc, rect: Rect, imageWidth: number, imageHeight: number): {
  doc: EditorDoc;
  id: string;
} {
  const id = newRegionId('manual');
  const region: Region = {
    id,
    source: 'manual',
    category: 'manual',
    rect: normalizeRegionRect(rect, imageWidth, imageHeight),
    selected: true,
  };
  return { doc: { ...doc, regions: [...doc.regions, region] }, id };
}

export function updateRegionRect(doc: EditorDoc, id: string, rect: Rect, imageWidth: number, imageHeight: number): EditorDoc {
  return {
    ...doc,
    regions: doc.regions.map((r) => (r.id === id ? { ...r, rect: normalizeRegionRect(rect, imageWidth, imageHeight) } : r)),
  };
}

/** Remove a region. Removing an automatic finding records it as rejected. */
export function removeRegion(doc: EditorDoc, id: string): EditorDoc {
  const target = doc.regions.find((r) => r.id === id);
  if (!target) return doc;
  return {
    regions: doc.regions.filter((r) => r.id !== id),
    rejected:
      target.source === 'automatic'
        ? [...doc.rejected, { category: target.category, rect: target.rect }]
        : doc.rejected,
  };
}

export function setRegionsSelected(doc: EditorDoc, ids: readonly string[] | 'all', selected: boolean): EditorDoc {
  const idSet = ids === 'all' ? null : new Set(ids);
  return {
    ...doc,
    regions: doc.regions.map((r) => ((idSet === null || idSet.has(r.id)) && r.selected !== selected ? { ...r, selected } : r)),
  };
}

/** Remove every region and forget rejected findings. */
export function resetDoc(): EditorDoc {
  return emptyDoc;
}

/**
 * Apply the results of a (re)scan. Rules:
 * 1. Manual regions are never changed.
 * 2. Previous automatic findings are replaced by the new results.
 * 3. A new finding that matches a previous automatic finding of the same
 *    category (IoU ≥ 0.5) keeps that finding's id and selected/deselected state.
 * 4. A new finding that matches one the user removed is not added again.
 * 5. New findings are selected for covering by default.
 */
export function applyScanResults(doc: EditorDoc, detections: readonly Detection[], imageWidth: number, imageHeight: number): EditorDoc {
  const manual = doc.regions.filter((r) => r.source === 'manual');
  const previousAuto = doc.regions.filter((r) => r.source === 'automatic');
  const used = new Set<string>();
  const next: Region[] = [];
  for (const d of detections) {
    const rect = normalizeRegionRect(d.rect, imageWidth, imageHeight);
    const isRejected = doc.rejected.some(
      (rej) => rej.category === d.category && rectIoU(rej.rect, rect) >= SAME_FINDING_IOU,
    );
    if (isRejected) continue;
    const previous = previousAuto.find(
      (p) => !used.has(p.id) && p.category === d.category && rectIoU(p.rect, rect) >= SAME_FINDING_IOU,
    );
    if (previous) used.add(previous.id);
    next.push({
      id: previous?.id ?? newRegionId(d.category),
      source: 'automatic',
      category: d.category,
      rect,
      selected: previous ? previous.selected : true,
      maskedSnippet: d.maskedSnippet,
      ocrConfidence: d.ocrConfidence,
    });
  }
  return { ...doc, regions: [...manual, ...next] };
}

/**
 * Merge overlapping detections of the same category into one (union of
 * boxes). Detections of different categories are kept separate.
 */
export function mergeOverlappingDetections(detections: readonly Detection[]): Detection[] {
  const result: Detection[] = [];
  for (const d of detections) {
    const existing = result.find((r) => r.category === d.category && overlapOfSmaller(r.rect, d.rect) >= 0.5);
    if (existing) {
      const x0 = Math.min(existing.rect.x, d.rect.x);
      const y0 = Math.min(existing.rect.y, d.rect.y);
      const x1 = Math.max(existing.rect.x + existing.rect.width, d.rect.x + d.rect.width);
      const y1 = Math.max(existing.rect.y + existing.rect.height, d.rect.y + d.rect.height);
      existing.rect = { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
      if (d.maskedSnippet.length > existing.maskedSnippet.length) existing.maskedSnippet = d.maskedSnippet;
      if (existing.ocrConfidence !== undefined && d.ocrConfidence !== undefined) {
        existing.ocrConfidence = Math.min(existing.ocrConfidence, d.ocrConfidence);
      }
    } else {
      result.push({ ...d, rect: { ...d.rect } });
    }
  }
  return result;
}
