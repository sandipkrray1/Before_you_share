#!/usr/bin/env node
/**
 * Records the Help menu demo videos (public/demo/<id>.webm).
 *
 *   npm run demos:record            # build the test bundle and record every demo
 *   node scripts/record-demos.mjs scan download   # re-record some demos (needs dist-e2e)
 *
 * The videos are silent screen recordings of the real app, driven by
 * Playwright, using a generated screenshot that contains only FAKE details
 * (example.com / example.org addresses, a dummy phone number and a dummy
 * account number). Text
 * recognition uses the deterministic test engine (only present in the
 * `e2e` build) so every recording is identical; the visible behaviour is
 * the same as with real OCR.
 *
 * A pointer, click ripple and captions are drawn on top of the page so
 * viewers can follow each step. They exist only in the recording browser.
 */
import { execFile, spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, rm, readdir, rename, stat } from 'node:fs/promises';
import { homedir } from 'node:os';
import { promisify } from 'node:util';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'package.json'));
const { chromium } = require('@playwright/test');

const PORT = 4319;
const BASE = `http://localhost:${PORT}/`;
const OUT_DIR = join(root, 'public', 'demo');
const TMP_DIR = join(root, 'node_modules', '.tmp', 'demo-recordings');
const VIEWPORT = { width: 1280, height: 800 };
const FILE_NAME = 'account-settings.png';

// ---------------------------------------------------------------------------
// Synthetic screenshot (fake data only)
// ---------------------------------------------------------------------------

const IMAGE = { width: 1000, height: 640 };
const LINES = [
  { key: 'title', text: 'Account settings', x: 60, y: 40, size: 30, bold: true },
  { key: 'name', text: 'Name: Jane Doe', x: 60, y: 130, size: 24 },
  { key: 'email', text: 'Email: jane.doe@example.com', x: 60, y: 185, size: 24 },
  { key: 'phone', text: 'Phone: +91 98765 43210', x: 60, y: 240, size: 24 },
  { key: 'backup', text: 'Backup email: sam.test@example.org', x: 60, y: 295, size: 24 },
  { key: 'address', text: 'Address: 221 Example Street, Pune 411001', x: 60, y: 350, size: 24 },
  { key: 'account', text: 'Account No: 50100123456789', x: 60, y: 405, size: 24 },
  { key: 'order', text: 'Order #12345 shipped on 12 March', x: 60, y: 460, size: 24 },
  { key: 'member', text: 'Member since 2021', x: 60, y: 515, size: 24 },
];

/** Draws the screenshot in a browser and returns PNG bytes plus word boxes. */
async function makeDemoImage(browser) {
  const page = await browser.newPage();
  const result = await page.evaluate(
    async ({ IMAGE, LINES }) => {
      const c = document.createElement('canvas');
      c.width = IMAGE.width;
      c.height = IMAGE.height;
      const g = c.getContext('2d');
      g.fillStyle = '#e9edf3';
      g.fillRect(0, 0, IMAGE.width, IMAGE.height);
      g.fillStyle = '#1f3a5f';
      g.fillRect(0, 0, IMAGE.width, 100);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.roundRect(30, 112, IMAGE.width - 60, IMAGE.height - 140, 14);
      g.fill();
      // Avatar with initials.
      g.fillStyle = '#c7d2fe';
      g.beginPath();
      g.arc(880, 210, 56, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#1e3a8a';
      g.font = 'bold 40px Arial';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('JD', 880, 212);
      g.textAlign = 'left';
      g.textBaseline = 'top';
      // Fake "Save" button.
      g.fillStyle = '#1f4fd1';
      g.beginPath();
      g.roundRect(800, 540, 140, 46, 8);
      g.fill();
      g.fillStyle = '#ffffff';
      g.font = 'bold 20px Arial';
      g.fillText('Save', 846, 552);

      const lines = [];
      const boxes = {};
      for (const l of LINES) {
        g.font = `${l.bold ? 'bold ' : ''}${l.size}px Arial`;
        g.fillStyle = l.key === 'title' ? '#ffffff' : '#111827';
        g.fillText(l.text, l.x, l.y);
        const words = [];
        let cursor = l.x;
        const space = g.measureText(' ').width;
        for (const w of l.text.split(' ')) {
          const width = g.measureText(w).width;
          words.push({ text: w, x: Math.round(cursor), y: l.y, width: Math.round(width), height: Math.round(l.size * 1.15), confidence: 88 + (words.length % 3) * 3 });
          cursor += width + space;
        }
        lines.push(words);
        boxes[l.key] = words;
      }
      const blob = await new Promise((r) => c.toBlob(r, 'image/png'));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return { b64: btoa(s), lines, boxes };
    },
    { IMAGE, LINES },
  );
  await page.close();
  return { png: Buffer.from(result.b64, 'base64'), lines: result.lines, boxes: result.boxes };
}

/** Union box of words [from, to) of a line, in image coordinates, with padding. */
function wordsBox(words, from = 0, to = words.length, pad = 6) {
  const ws = words.slice(from, to);
  const x0 = Math.min(...ws.map((w) => w.x)) - pad;
  const y0 = Math.min(...ws.map((w) => w.y)) - pad;
  const x1 = Math.max(...ws.map((w) => w.x + w.width)) + pad;
  const y1 = Math.max(...ws.map((w) => w.y + w.height)) + pad;
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

// ---------------------------------------------------------------------------
// Overlay drawn on top of the page (pointer, click ripple, captions, title)
// ---------------------------------------------------------------------------

function overlayInit() {
  const css = `
    .demo-ov[popover] { inset: auto; margin: 0; padding: 0; border: 0; background: transparent; overflow: visible; color: inherit; }
    #demo-cursor { position: fixed; left: 0; top: 0; width: 34px; height: 34px; pointer-events: none; transform: translate(-100px, -100px); z-index: 2147483647; }
    #demo-cursor svg { position: absolute; left: -3px; top: -2px; filter: drop-shadow(0 2px 3px rgb(0 0 0 / .45)); }
    #demo-cursor .ring { position: absolute; left: -20px; top: -20px; width: 40px; height: 40px; border-radius: 50%; border: 3px solid #f59e0b; opacity: 0; transform: scale(.4); transition: opacity .25s, transform .25s; }
    #demo-cursor.down .ring { opacity: 1; transform: scale(1); }
    #demo-caption { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%); max-width: min(980px, 90vw); padding: 14px 26px; border-radius: 14px;
      background: rgb(17 24 39 / .9); color: #fff; font: 600 22px/1.35 system-ui, 'Segoe UI', Arial, sans-serif; text-align: center; box-shadow: 0 8px 30px rgb(0 0 0 / .35); transition: opacity .3s; pointer-events: none; }
    #demo-caption.hidden { opacity: 0; }
    #demo-caption kbd { font: 700 18px ui-monospace, Consolas, monospace; background: #374151; border: 1px solid #6b7280; border-bottom-width: 3px; border-radius: 6px; padding: 1px 8px; margin: 0 2px; }
    #demo-title { position: fixed; inset: 0; width: 100vw; height: 100vh; display: grid; place-content: center; text-align: center; gap: 14px;
      background: linear-gradient(135deg, #1f3a5f, #1f4fd1); color: #fff; font-family: system-ui, 'Segoe UI', Arial, sans-serif; transition: opacity .5s; pointer-events: none; }
    #demo-title.hidden { opacity: 0; }
    #demo-title .t-app { font-size: 22px; letter-spacing: .08em; text-transform: uppercase; opacity: .85; }
    #demo-title .t-main { font-size: 46px; font-weight: 800; max-width: 900px; }
    #demo-title .t-sub { font-size: 20px; opacity: .85; }
  `;
  const setup = () => {
    if (document.getElementById('demo-cursor')) return;
    const style = document.createElement('style');
    style.textContent = css;
    document.head.appendChild(style);
    const mk = (id, html) => {
      const el = document.createElement('div');
      el.id = id;
      el.className = 'demo-ov';
      el.setAttribute('popover', 'manual');
      el.innerHTML = html;
      document.body.appendChild(el);
      return el;
    };
    const cursor = mk(
      'demo-cursor',
      '<div class="ring"></div><svg width="30" height="34" viewBox="0 0 30 34"><path d="M3 2 L3 27 L9.5 21 L14 31 L18.5 29 L14 19.5 L23 19.5 Z" fill="#111" stroke="#fff" stroke-width="2.2" stroke-linejoin="round"/></svg>',
    );
    const caption = mk('demo-caption', '');
    caption.classList.add('hidden');
    const title = mk('demo-title', '');
    title.classList.add('hidden');
    const order = [title, caption, cursor];
    const raise = () => {
      for (const el of order) {
        if (el.matches(':popover-open')) el.hidePopover();
        el.showPopover();
      }
    };
    raise();
    window.addEventListener('pointermove', (e) => (cursor.style.transform = `translate(${e.clientX}px, ${e.clientY}px)`), true);
    window.addEventListener('pointerdown', () => cursor.classList.add('down'), true);
    window.addEventListener('pointerup', () => setTimeout(() => cursor.classList.remove('down'), 120), true);
    window.__demo = {
      raise,
      caption(html) {
        if (!html) return caption.classList.add('hidden');
        caption.innerHTML = html;
        caption.classList.remove('hidden');
      },
      title(main, sub) {
        title.innerHTML = `<div class="t-app">Before You Share · Demo</div><div class="t-main"></div><div class="t-sub"></div>`;
        title.querySelector('.t-main').textContent = main;
        title.querySelector('.t-sub').textContent = sub;
        title.classList.remove('hidden');
      },
      hideTitle() {
        title.classList.add('hidden');
      },
    };
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', setup);
  else setup();
}

// ---------------------------------------------------------------------------
// Director: smooth, visible interactions
// ---------------------------------------------------------------------------

class Director {
  constructor(page, image) {
    this.page = page;
    this.image = image;
    this.pos = { x: VIEWPORT.width / 2, y: VIEWPORT.height - 140 };
  }

  wait(ms) {
    return this.page.waitForTimeout(ms);
  }

  async caption(html, holdMs = 2200) {
    await this.page.evaluate((h) => window.__demo.caption(h), html);
    if (holdMs) await this.wait(holdMs);
  }

  async title(main, sub) {
    await this.page.evaluate(([m, s]) => window.__demo.title(m, s), [main, sub]);
    await this.page.mouse.move(this.pos.x, this.pos.y);
    await this.wait(2400);
    await this.page.evaluate(() => window.__demo.hideTitle());
    await this.wait(600);
  }

  /** Re-stack the overlay above a modal dialog that just opened. */
  async raise() {
    await this.page.evaluate(() => window.__demo.raise());
  }

  async point(target) {
    if ('x' in target && 'y' in target && typeof target.x === 'number') return target;
    await target.scrollIntoViewIfNeeded();
    const b = await target.boundingBox();
    if (!b) throw new Error('Element not visible');
    return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
  }

  async moveTo(target, duration = 650) {
    const to = await this.point(target);
    const from = { ...this.pos };
    const steps = Math.max(4, Math.round(duration / 22));
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
      await this.page.mouse.move(from.x + (to.x - from.x) * e, from.y + (to.y - from.y) * e);
      await this.wait(12);
    }
    this.pos = to;
  }

  async click(target, { pause = 280, after = 500 } = {}) {
    await this.moveTo(target);
    await this.wait(pause);
    await this.page.mouse.down();
    await this.wait(110);
    await this.page.mouse.up();
    await this.wait(after);
  }

  async drag(from, to, duration = 900) {
    await this.moveTo(from);
    await this.wait(250);
    await this.page.mouse.down();
    await this.wait(80);
    await this.moveTo(to, duration);
    await this.wait(120);
    await this.page.mouse.up();
    await this.wait(500);
  }

  async view() {
    const canvas = this.page.getByTestId('editor-canvas');
    const box = await canvas.boundingBox();
    const num = async (a) => Number(await canvas.getAttribute(a));
    return { box, scale: await num('data-scale'), ox: await num('data-offset-x'), oy: await num('data-offset-y') };
  }

  /** Client point for an image-space point. */
  async img(x, y) {
    const v = await this.view();
    return { x: v.box.x + v.ox + x * v.scale, y: v.box.y + v.oy + y * v.scale };
  }

  async drawCover(rect, duration = 900) {
    const a = await this.img(rect.x, rect.y);
    const b = await this.img(rect.x + rect.width, rect.y + rect.height);
    await this.drag(a, b, duration);
  }

  async press(key, after = 600) {
    await this.page.keyboard.press(key);
    await this.wait(after);
  }

  /** Button by visible label. The active tool's name starts with "✓ " (CSS ::before). */
  button(name) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, (c) => '\\' + c);
    return this.page.getByRole('button', { name: new RegExp('^(✓ )?' + escaped + '$') });
  }

  /** Open the demo image. `animated` shows the file-picker click. */
  async openImage(animated = false) {
    const file = { name: FILE_NAME, mimeType: 'image/png', buffer: this.image.png };
    if (animated) {
      const chooser = this.page.waitForEvent('filechooser');
      await this.click(this.button('Choose an image'), { after: 200 });
      await (await chooser).setFiles(file);
    } else {
      await this.page.getByTestId('file-input').setInputFiles(file);
    }
    await this.page.getByTestId('editor-canvas').waitFor();
    await this.wait(700);
  }

  async scan({ narrate = true } = {}) {
    if (narrate) await this.caption('Click <b>“Scan image”</b> to look for email addresses, phone numbers and account numbers.', 900);
    await this.click(this.page.getByTestId('scan-button'), { after: 200 });
    if (narrate) await this.caption('Text is read on this device. You can cancel at any time.', 0);
    await this.page.getByTestId('auto-findings').waitFor();
    await this.page.getByTestId('scan-button').waitFor();
    await this.wait(900);
  }

  finding(prefix) {
    return this.page.locator(`button[aria-label^="${prefix}"]`).first();
  }
}

// ---------------------------------------------------------------------------
// Demo scripts (ids must match DEMO_VIDEOS in src/help/helpContent.ts)
// ---------------------------------------------------------------------------

const B = (img) => img.boxes;

const DEMOS = {
  async upload(d) {
    await d.title('How to upload an image', 'Open a screenshot in the editor');
    await d.caption('This is the start screen.', 1500);
    await d.moveTo(d.page.locator('.upload__title'));
    await d.caption('You can drag and drop a screenshot onto this area…', 2000);
    await d.caption('…or click <b>“Choose an image”</b> and pick a PNG or JPG file.', 1000);
    await d.openImage(true);
    await d.caption('The screenshot opens in the editor.', 2000);
    await d.moveTo(d.page.locator('.header__privacy'));
    await d.caption('Nothing is uploaded — the image stays on your device.', 2400);
    await d.caption('Tip: you can also paste a screenshot with <kbd>Ctrl</kbd>+<kbd>V</kbd> (<kbd>⌘</kbd><kbd>V</kbd> on a Mac).', 2800);
  },

  async scan(d) {
    await d.title('How to scan an image for covers', 'Find email addresses, phone numbers and account numbers automatically');
    await d.openImage();
    await d.caption('Your screenshot is open in the editor.', 1500);
    await d.scan();
    const e = wordsBox(d.image.boxes.email, 1);
    await d.moveTo(await d.img(e.x + e.width / 2, e.y + e.height / 2));
    await d.caption('Suggested covers appear on the image…', 2200);
    await d.moveTo(d.page.getByTestId('auto-findings'));
    await d.caption('…and in the <b>“Possible sensitive information”</b> list.', 2400);
    const acc = wordsBox(d.image.boxes.account, 2);
    await d.moveTo(await d.img(acc.x + acc.width / 2, acc.y + acc.height / 2));
    await d.caption('Account numbers next to a label such as “Account No” or “A/c” are found too.', 2600);
    await d.moveTo(d.page.locator('[data-category="account"]'));
    await d.caption('The list shows only the last four digits, so it never reveals the number.', 2600);
    await d.caption('Each suggestion starts ticked, so it will be covered. Review every item.', 2600);
    await d.caption('Then cover anything else (names, addresses…) by hand and check the preview.', 2600);
  },

  async rescan(d) {
    const b = B(d.image);
    await d.title('How to rescan an image', 'Run detection again without losing your own work');
    await d.openImage();
    await d.scan({ narrate: false });
    await d.caption('After a first scan, suppose you remove a suggestion…', 900);
    await d.click(d.finding('Remove Email address: s'));
    await d.caption('…and draw a cover of your own.', 600);
    await d.drawCover(wordsBox(b.name, 1));
    await d.caption('Click <b>“Scan again”</b> to run detection one more time.', 900);
    await d.click(d.page.getByTestId('scan-button'), { after: 200 });
    await d.page.getByTestId('cancel-scan').waitFor({ state: 'detached' });
    await d.wait(700);
    await d.moveTo(d.page.getByTestId('findings-panel'));
    await d.caption('Your manual cover is kept…', 2000);
    await d.caption('…and the suggestion you removed is not added back.', 2600);
  },

  async clear(d) {
    const b = B(d.image);
    await d.title('How to clear the image', 'Remove the screenshot and all covers from the page');
    await d.openImage();
    await d.drawCover(wordsBox(b.name, 1), 600);
    await d.caption('To start over, or to remove the screenshot from the page, click <b>“Clear image”</b>.', 1200);
    await d.click(d.page.getByTestId('clear-image'));
    await d.page.getByTestId('upload-area').waitFor();
    await d.caption('The image and all covers are gone. Nothing from it is kept by this page.', 2800);
    await d.caption('Your original file on your device is never changed.', 2200);
  },

  async 'remove-cover'(d) {
    const b = B(d.image);
    await d.title('How to remove a cover from text', 'Keep text visible that does not need hiding');
    await d.openImage();
    await d.scan({ narrate: false });
    await d.caption('To leave an item visible, untick it. It stays in the list but will not be covered.', 900);
    await d.click(d.page.locator('[data-category="phone"] input[type="checkbox"]'));
    await d.wait(1300);
    await d.caption('To delete a cover entirely, click <b>“Remove”</b>.', 900);
    await d.click(d.finding('Remove Email address: s'));
    await d.wait(800);
    await d.caption('Or choose <b>“Select”</b>, click a cover on the image…', 800);
    await d.click(d.button('Select'));
    const e = wordsBox(b.email, 1);
    await d.click(await d.img(e.x + e.width / 2, e.y + e.height / 2));
    await d.caption('…and press <kbd>Delete</kbd>.', 1000);
    await d.press('Delete', 1200);
    await d.caption('Changed your mind? Click <b>“Undo”</b>.', 800);
    await d.click(d.button('Undo'));
    await d.wait(1600);
  },

  async 'manual-cover'(d) {
    const b = B(d.image);
    await d.title('How to make a manual cover', 'Hide anything the scan did not find');
    await d.openImage();
    await d.moveTo(d.button('Draw cover'));
    await d.caption('<b>“Draw cover”</b> is the default tool (it shows a tick).', 2000);
    await d.caption('Drag over anything you want hidden — for example a name.', 800);
    await d.drawCover(wordsBox(b.name, 1), 1100);
    await d.moveTo(d.page.getByTestId('manual-findings'));
    await d.caption('The cover appears on the image and under <b>“Manual covers”</b>.', 2400);
    await d.caption('Draw as many covers as you need.', 600);
    const addr = wordsBox(b.address, 1, 5);
    await d.drawCover(addr, 1100);
    await d.caption('Drag a handle on the highlighted cover to adjust its size.', 800);
    const full = wordsBox(b.address, 1);
    await d.drag(await d.img(addr.x + addr.width, addr.y + addr.height / 2), await d.img(full.x + full.width, addr.y + addr.height / 2), 900);
    await d.caption('Check the preview before sharing. Automatic detection may miss details.', 2400);
  },

  async 'move-resize'(d) {
    const b = B(d.image);
    await d.title('How to move and resize a cover', 'Adjust a cover so it fits exactly');
    await d.openImage();
    const target = wordsBox(b.address, 1);
    const wrong = { x: target.x + 70, y: target.y + 34, width: target.width * 0.55, height: target.height };
    await d.drawCover(wrong, 600);
    await d.caption('This cover is in the wrong place. Choose <b>“Select”</b>.', 900);
    await d.click(d.button('Select'));
    await d.caption('Drag the cover into position.', 700);
    const grab = { x: wrong.x + 30, y: wrong.y + wrong.height / 2 };
    await d.drag(await d.img(grab.x, grab.y), await d.img(grab.x - 70, grab.y - 34), 1000);
    await d.caption('Drag a corner or edge handle to resize it.', 700);
    const moved = { x: wrong.x - 70, y: wrong.y - 34, width: wrong.width, height: wrong.height };
    await d.drag(
      await d.img(moved.x + moved.width, moved.y + moved.height),
      await d.img(target.x + target.width - 3, target.y + target.height),
      1100,
    );
    await d.caption('For fine adjustments, use the arrow keys. <kbd>Shift</kbd> + arrow moves 10 pixels.', 600);
    for (let i = 0; i < 3; i++) await d.press('ArrowRight', 350);
    await d.wait(800);
    await d.caption('Press <kbd>Delete</kbd> to remove the highlighted cover, or <kbd>Esc</kbd> to un-highlight it.', 2600);
  },

  async navigate(d) {
    const b = B(d.image);
    await d.title('How to navigate to a particular cover', 'Jump straight to a cover, even when zoomed in');
    await d.openImage();
    await d.scan({ narrate: false });
    await d.drawCover(wordsBox(b.address, 1), 600);
    await d.press('Escape', 300);
    await d.caption('When you zoom in, some covers end up off-screen.', 600);
    for (let i = 0; i < 4; i++) await d.click(d.page.getByRole('button', { name: 'Zoom in' }), { pause: 120, after: 250 });
    await d.wait(1000);
    await d.caption('Click <b>“Show”</b> next to an item in the list to jump to it.', 900);
    await d.click(d.finding('Show Phone number'));
    await d.caption('The view moves to that cover and highlights it.', 2400);
    await d.click(d.finding('Show Manual cover'));
    await d.caption('It works for every item, including your own manual covers.', 2400);
    await d.caption('With <b>“Select”</b>, clicking a cover on the image highlights it in the list.', 800);
    await d.click(d.button('Select'));
    const e = wordsBox(b.email, 1);
    await d.click(await d.img(e.x + e.width / 2, e.y + e.height / 2));
    await d.moveTo(d.page.locator('[data-focused="true"]'));
    await d.wait(1600);
    await d.caption('Click <b>“Fit”</b> to see the whole image again.', 800);
    await d.click(d.button('Fit'));
    await d.wait(1600);
  },

  async 'zoom-pan'(d) {
    await d.title('How to zoom and pan', 'Get close to small text and move around the image');
    await d.openImage();
    await d.caption('Click <b>“+”</b> to zoom in.', 700);
    for (let i = 0; i < 3; i++) await d.click(d.page.getByRole('button', { name: 'Zoom in' }), { pause: 150, after: 450 });
    await d.caption('Click <b>“−”</b> to zoom out.', 700);
    await d.click(d.page.getByRole('button', { name: 'Zoom out' }));
    await d.caption('Choose <b>“Pan”</b>, then drag to move around the image.', 800);
    await d.click(d.button('Pan'));
    const c = await d.view();
    const mid = { x: c.box.x + c.box.width / 2, y: c.box.y + c.box.height / 2 };
    await d.drag(mid, { x: mid.x + 260, y: mid.y + 160 }, 1200);
    await d.drag({ x: mid.x + 100, y: mid.y + 120 }, { x: mid.x - 200, y: mid.y - 40 }, 1200);
    await d.caption('You can also hold <kbd>Ctrl</kbd> and scroll on the image to zoom at the pointer.', 600);
    await d.moveTo({ x: mid.x - 120, y: mid.y - 60 });
    await d.page.keyboard.down('Control');
    for (let i = 0; i < 6; i++) {
      await d.page.mouse.wheel(0, 60);
      await d.wait(120);
    }
    await d.page.keyboard.up('Control');
    await d.wait(900);
    await d.caption('Click <b>“Fit”</b> to see the whole image again.', 700);
    await d.click(d.button('Fit'));
    await d.wait(1500);
  },

  async 'undo-redo'(d) {
    const b = B(d.image);
    await d.title('How to undo, redo and reset', 'Step back through your changes');
    await d.openImage();
    await d.caption('Here are two covers.', 300);
    await d.drawCover(wordsBox(b.name, 1), 600);
    await d.drawCover(wordsBox(b.address, 1), 600);
    await d.caption('Click <b>“Undo”</b> to reverse the last change.', 800);
    await d.click(d.button('Undo'), { after: 1200 });
    await d.caption('Click it again to go back another step.', 600);
    await d.click(d.button('Undo'), { after: 1200 });
    await d.caption('Click <b>“Redo”</b> to put a change back.', 600);
    await d.click(d.button('Redo'), { after: 1400 });
    await d.caption('<b>“Reset”</b> removes every cover and suggestion at once…', 600);
    await d.click(d.button('Reset'), { after: 1400 });
    await d.caption('…and it can be undone too.', 600);
    await d.click(d.button('Undo'), { after: 1200 });
    await d.caption('Shortcuts: <kbd>Ctrl</kbd>+<kbd>Z</kbd> to undo, <kbd>Ctrl</kbd>+<kbd>Y</kbd> to redo.', 2600);
  },

  async 'cover-colour'(d) {
    const b = B(d.image);
    await d.title('How to change the cover colour', 'Match covers to your screenshot');
    await d.openImage();
    await d.scan({ narrate: false });
    await d.drawCover(wordsBox(b.name, 1), 600);
    await d.press('Escape', 300);
    await d.moveTo(d.page.locator('.swatch[data-color="#000000"]'));
    await d.caption('Covers are black by default. Choose another colour here.', 1800);
    await d.click(d.page.locator('.swatch[data-color="#ffffff"]'));
    await d.caption('White suits light backgrounds…', 1800);
    await d.click(d.page.locator('.swatch[data-color="#6b7280"]'));
    await d.caption('…grey is another option…', 1600);
    await d.moveTo(d.page.getByLabel('Custom cover colour'));
    await d.caption('…or pick any colour with the colour picker.', 2000);
    await d.click(d.page.locator('.swatch[data-color="#ffffff"]'));
    await d.caption('The download uses the same colour. Click <b>“Preview”</b> to check.', 800);
    await d.click(d.page.getByTestId('preview-button'));
    await d.page.getByTestId('preview-dialog').waitFor();
    await d.raise();
    await d.moveTo(d.page.getByTestId('preview-image'));
    await d.caption('Covers are solid blocks: the pixels underneath are replaced.', 2600);
  },

  async download(d) {
    const b = B(d.image);
    await d.title('How to download the cleaned image', 'Preview and save the covered screenshot');
    await d.openImage();
    await d.scan({ narrate: false });
    await d.drawCover(wordsBox(b.name, 1), 600);
    await d.drawCover(wordsBox(b.address, 1), 600);
    await d.caption('When everything private is covered, click <b>“Preview”</b>.', 800);
    await d.click(d.page.getByTestId('preview-button'));
    await d.page.getByTestId('preview-dialog').waitFor();
    await d.raise();
    await d.moveTo(d.page.getByTestId('preview-image'));
    await d.caption('This is exactly what will be downloaded. Check it carefully.', 2600);
    await d.caption('Click <b>“Download PNG”</b>.', 700);
    const download = d.page.waitForEvent('download');
    await d.click(d.page.getByTestId('preview-download'));
    await download;
    await d.caption('Saved as <b>account-settings_cleaned.png</b>. Your original file is unchanged.', 2800);
    await d.click(d.page.getByRole('button', { name: 'Close preview' }));
    await d.moveTo(d.page.getByTestId('download-button'));
    await d.caption('You can also use <b>“Download PNG”</b> in the toolbar directly.', 2400);
  },
};

// ---------------------------------------------------------------------------
// Compression (Playwright's raw recordings are ~1 Mbit/s; screen content
// compresses ~6x with VP9 at constant quality)
// ---------------------------------------------------------------------------

/** ffmpeg from $FFMPEG, Playwright's browser cache, or PATH. */
async function findFfmpeg() {
  if (process.env.FFMPEG) return process.env.FFMPEG;
  const caches = [
    process.env.PLAYWRIGHT_BROWSERS_PATH,
    process.env.LOCALAPPDATA && join(process.env.LOCALAPPDATA, 'ms-playwright'),
    join(homedir(), '.cache', 'ms-playwright'),
    join(homedir(), 'Library', 'Caches', 'ms-playwright'),
  ].filter(Boolean);
  for (const cache of caches) {
    if (!existsSync(cache)) continue;
    const dirs = (await readdir(cache)).filter((d) => d.startsWith('ffmpeg-')).sort().reverse();
    for (const d of dirs) {
      for (const exe of ['ffmpeg-win64.exe', 'ffmpeg-linux', 'ffmpeg-mac', 'ffmpeg']) {
        if (existsSync(join(cache, d, exe))) return join(cache, d, exe);
      }
    }
  }
  return 'ffmpeg';
}

async function compress(ffmpeg, file) {
  const tmp = file.replace(/\.webm$/, '.small.webm');
  await promisify(execFile)(
    ffmpeg,
    ['-hide_banner', '-loglevel', 'error', '-y', '-i', file, '-c:v', 'libvpx-vp9', '-b:v', '0', '-crf', '42', '-deadline', 'good', '-cpu-used', '5', '-row-mt', '1', '-an', tmp],
    { timeout: 10 * 60 * 1000 },
  );
  await rename(tmp, file);
}

// ---------------------------------------------------------------------------
// Runner
// ---------------------------------------------------------------------------

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Preview server did not start at ${url}`);
}

async function main() {
  if (!existsSync(join(root, 'dist-e2e', 'index.html'))) {
    console.error('dist-e2e is missing. Run "npm run demos:record" (it builds first) or "npm run build:e2e".');
    process.exit(1);
  }
  const wanted = process.argv.slice(2);
  const unknown = wanted.filter((id) => !(id in DEMOS));
  if (unknown.length) {
    console.error(`Unknown demo id(s): ${unknown.join(', ')}. Known: ${Object.keys(DEMOS).join(', ')}`);
    process.exit(1);
  }
  const ids = wanted.length ? wanted : Object.keys(DEMOS);

  const server = spawn(process.execPath, [join(root, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--mode', 'e2e', '--port', String(PORT), '--strictPort', '--bypass-lock'], {
    cwd: root,
    stdio: ['ignore', 'ignore', 'pipe'],
  });
  let serverErrors = '';
  server.stderr.on('data', (chunk) => (serverErrors += chunk));
  server.on('exit', (code) => {
    if (code && serverErrors) console.error(`Preview server stopped: ${serverErrors}`);
  });
  const browser = await chromium.launch();
  let failed = false;
  try {
    await waitForServer(BASE);
    await mkdir(OUT_DIR, { recursive: true });
    await rm(TMP_DIR, { recursive: true, force: true });
    const image = await makeDemoImage(browser);
    const fixture = { mode: 'success', delayMs: 2200, lines: image.lines };

    for (const id of ids) {
      process.stdout.write(`Recording ${id}… `);
      const context = await browser.newContext({
        viewport: VIEWPORT,
        deviceScaleFactor: 1,
        bypassCSP: true, // allows the overlay's <style>; the app itself is unchanged
        recordVideo: { dir: TMP_DIR, size: VIEWPORT },
        colorScheme: 'light',
        reducedMotion: 'no-preference',
      });
      await context.addInitScript((f) => {
        window.__BYS_OCR_FIXTURE__ = f;
      }, fixture);
      await context.addInitScript(overlayInit);
      const page = await context.newPage();
      const video = page.video();
      try {
        await page.goto(BASE);
        await page.waitForFunction(() => !!window.__demo);
        const d = new Director(page, image);
        await DEMOS[id](d);
        await d.caption('', 0);
        await d.wait(400);
      } catch (err) {
        failed = true;
        console.error(`\n  ✗ ${id} failed: ${err instanceof Error ? err.message : err}`);
      }
      await context.close();
      if (!failed) {
        const dest = join(OUT_DIR, `${id}.webm`);
        await video.saveAs(dest);
        const { size } = await stat(dest);
        console.log(`saved (${(size / 1024).toFixed(0)} KB)`);
      }
      await video.delete().catch(() => {});
      if (failed) break;
    }
  } finally {
    await browser.close();
    server.kill();
    await rm(TMP_DIR, { recursive: true, force: true });
  }
  if (failed) process.exit(1);

  if (!process.env.DEMO_NO_COMPRESS) {
    const ffmpeg = await findFfmpeg();
    console.log(`Compressing with ${ffmpeg}…`);
    const queue = [...ids];
    const worker = async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        const file = join(OUT_DIR, `${id}.webm`);
        try {
          await compress(ffmpeg, file);
          console.log(`  ${id}: ${((await stat(file)).size / 1024).toFixed(0)} KB`);
        } catch (err) {
          const reason = err instanceof Error ? err.message.split(/\r?\n/)[0] : String(err);
          console.warn(`  ${id}: left uncompressed (${reason})`);
        }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  }
  const files = (await readdir(OUT_DIR)).filter((f) => f.endsWith('.webm'));
  console.log(`Done. ${files.length} demo video(s) in public/demo/.`);
}

await main();
