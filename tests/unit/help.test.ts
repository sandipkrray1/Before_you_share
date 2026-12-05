import { readFileSync, existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { HELP_MENU } from '../../src/components/HelpMenu';
import { revealRect } from '../../src/editor/geometry';
import { BUTTON_GROUPS, DEMO_VIDEOS, HELP_TOPICS, demoVideoUrl, shortcutList } from '../../src/help/helpContent';

// Vitest runs from the project root.
const fromRoot = (p: string) => resolve(process.cwd(), p);
const read = (p: string) => readFileSync(fromRoot(p), 'utf8');

describe('help content', () => {
  it('has unique topic, button-group and demo ids', () => {
    for (const ids of [HELP_TOPICS.map((t) => t.id), BUTTON_GROUPS.map((g) => g.id), DEMO_VIDEOS.map((d) => d.id)]) {
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it('documents every button and control label used in the UI', () => {
    const documented = BUTTON_GROUPS.flatMap((g) => g.items.map((i) => i.name)).join(' | ');
    const labels = [
      'Choose an image',
      'Scan image',
      'Cancel scan',
      'Scan again',
      'Retry scan',
      'Select',
      'Draw cover',
      'Pan',
      'Zoom out',
      'Zoom in',
      'Fit',
      'Undo',
      'Redo',
      'Reset',
      'Black',
      'Custom colour',
      'Select all',
      'Deselect all',
      'Show',
      'Remove',
      'Preview',
      'Download PNG',
      'Close preview',
      'Replace image',
      'Clear image',
      'Help',
    ];
    for (const label of labels) expect(documented, label).toContain(label);
  });

  it('every toolbar button text appears in the help', () => {
    const toolbar = read('src/components/Toolbar.tsx');
    const texts = [...toolbar.matchAll(/>\s*\n\s*([A-Z][A-Za-z ]+)\n\s*<\/button>/g)].map((m) => m[1].trim());
    expect(texts.length).toBeGreaterThan(5);
    const documented = BUTTON_GROUPS.flatMap((g) => g.items.map((i) => i.name)).join(' | ');
    for (const t of texts) expect(documented, t).toContain(t);
  });

  it('lists shortcuts for both platforms', () => {
    expect(shortcutList(false).map((s) => s.keys)).toContain('Ctrl+Z');
    expect(shortcutList(true).map((s) => s.keys)).toContain('⌘Z');
  });
});

describe('help menu', () => {
  it('has a "Demo video" submenu with every demo and a buttons submenu with every group', () => {
    const demos = HELP_MENU.find((e) => e.id === 'demos');
    expect(demos?.kind).toBe('sub');
    expect(demos?.label).toBe('Demo video');
    if (demos?.kind !== 'sub') throw new Error('not a submenu');
    expect(demos.children.map((c) => c.target.anchor)).toEqual(DEMO_VIDEOS.map((d) => d.id));

    const buttons = HELP_MENU.find((e) => e.id === 'buttons');
    if (buttons?.kind !== 'sub') throw new Error('not a submenu');
    for (const g of BUTTON_GROUPS) expect(buttons.children.some((c) => c.target.anchor === g.id)).toBe(true);
  });

  it('includes manual selection and About entries', () => {
    const labels = HELP_MENU.map((e) => e.label);
    expect(labels).toContain('How to do manual selection');
    expect(labels).toContain('About Before You Share');
  });

  it('covers the demo topics that were asked for', () => {
    const titles = DEMO_VIDEOS.map((d) => d.title);
    for (const t of [
      'How to upload an image',
      'How to scan an image for covers',
      'How to rescan an image',
      'How to clear the image',
      'How to remove a cover from text',
      'How to make a manual cover',
      'How to navigate to a particular cover',
      'How to download the cleaned image',
    ]) {
      expect(titles).toContain(t);
    }
  });
});

describe('demo videos', () => {
  it('ship a WebM file for every demo', () => {
    for (const d of DEMO_VIDEOS) {
      const url = fromRoot(`public/demo/${d.id}.webm`);
      expect(existsSync(url), `${d.id}.webm missing — run npm run demos:record`).toBe(true);
      const bytes = readFileSync(url);
      // EBML magic number (Matroska / WebM).
      expect([...bytes.subarray(0, 4)]).toEqual([0x1a, 0x45, 0xdf, 0xa3]);
      expect(statSync(url).size).toBeLessThan(3 * 1024 * 1024);
    }
  });

  it('has a recording script for every demo and no extras', () => {
    const script = read('scripts/record-demos.mjs');
    const block = script.slice(script.indexOf('const DEMOS = {'), script.indexOf('// Runner'));
    const ids = [...block.matchAll(/^ {2}async (?:'([\w-]+)'|(\w+))\(d\)/gm)].map((m) => m[1] ?? m[2]);
    expect(ids.sort()).toEqual(DEMO_VIDEOS.map((d) => d.id).sort());
  });

  it('serves videos from the same origin', () => {
    expect(demoVideoUrl('upload')).toBe('/demo/upload.webm');
  });
});

describe('revealRect', () => {
  const view = { scale: 2, offsetX: -400, offsetY: -300 };

  it('returns null when the rect is already visible', () => {
    // image (300,200)-(350,230) → view (200,100)-(300,160), inside 800×600
    expect(revealRect(view, { x: 300, y: 200, width: 50, height: 30 }, 800, 600)).toBeNull();
  });

  it('centres an off-screen rect without changing the zoom', () => {
    const next = revealRect(view, { x: 10, y: 10, width: 40, height: 20 }, 800, 600)!;
    expect(next.scale).toBe(2);
    expect(next.offsetX + 30 * 2).toBe(400);
    expect(next.offsetY + 20 * 2).toBe(300);
  });

  it('zooms out when the rect is larger than the viewport', () => {
    const next = revealRect(view, { x: 0, y: 0, width: 1000, height: 100 }, 800, 600)!;
    expect(next.scale).toBeCloseTo((800 - 48) / 1000);
    const left = next.offsetX;
    const right = next.offsetX + 1000 * next.scale;
    expect(left).toBeGreaterThanOrEqual(23.9);
    expect(right).toBeLessThanOrEqual(800 - 23.9);
  });

  it('ignores an unmeasured viewport', () => {
    expect(revealRect(view, { x: 0, y: 0, width: 10, height: 10 }, 0, 0)).toBeNull();
  });
});
