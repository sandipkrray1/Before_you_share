#!/usr/bin/env node
/**
 * Renders public/social-preview.png (1200×630), the image shown when the site
 * link is shared (WhatsApp, LinkedIn, Slack, X…) and usable as the GitHub
 * repository's social preview. Uses only fake example text.
 *
 *   node scripts/make-social-preview.mjs
 */
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(join(root, 'package.json'));
const { chromium } = require('@playwright/test');

const html = `<!doctype html><html><head><style>
  * { box-sizing: border-box; margin: 0; }
  body { width: 1200px; height: 630px; font-family: 'Segoe UI', system-ui, Arial, sans-serif;
    background: linear-gradient(135deg, #1f3a5f 0%, #1f4fd1 100%); color: #fff; display: flex; align-items: center; gap: 56px; padding: 0 72px; }
  .text { flex: 1; }
  .brand { display: flex; align-items: center; gap: 18px; margin-bottom: 26px; }
  .logo { width: 72px; height: 72px; border-radius: 16px; background: #fff; display: grid; gap: 9px; padding: 15px 13px; align-content: center; }
  .logo i { display: block; height: 11px; border-radius: 2px; }
  h1 { font-size: 58px; font-weight: 800; letter-spacing: -0.5px; }
  .tag { font-size: 34px; font-weight: 600; line-height: 1.25; margin-bottom: 26px; }
  .sub { font-size: 24px; opacity: .88; line-height: 1.4; }
  .pill { display: inline-block; margin-top: 26px; font-size: 20px; font-weight: 600; background: rgb(255 255 255 / .16); border: 1px solid rgb(255 255 255 / .35); padding: 8px 18px; border-radius: 999px; }
  .card { width: 430px; background: #fff; color: #111827; border-radius: 18px; box-shadow: 0 24px 60px rgb(0 0 0 / .35); overflow: hidden; }
  .card header { background: #e9edf3; padding: 16px 22px; font-weight: 700; font-size: 22px; color: #1f3a5f; }
  .row { display: flex; align-items: center; gap: 12px; padding: 14px 22px; font-size: 21px; border-top: 1px solid #eef1f5; }
  .row b { width: 140px; font-weight: 600; color: #4b5563; }
  .bar { height: 26px; background: #000; border-radius: 3px; flex: none; }
  .plain { color: #111827; }
</style></head><body>
  <div class="text">
    <div class="brand"><div class="logo"><i style="background:#1f3a5f"></i><i style="background:#000"></i></div><h1>Before You Share</h1></div>
    <p class="tag">Hide private details in screenshots before you share them.</p>
    <p class="sub">Emails, phone numbers and account numbers are found automatically. Cover anything else with a drag.</p>
    <span class="pill">🔒 Runs in your browser — nothing is uploaded</span>
  </div>
  <div class="card">
    <header>Account settings</header>
    <div class="row"><b>Name</b><span class="bar" style="width:150px"></span></div>
    <div class="row"><b>Email</b><span class="bar" style="width:220px"></span></div>
    <div class="row"><b>Phone</b><span class="bar" style="width:180px"></span></div>
    <div class="row"><b>Account No</b><span class="bar" style="width:200px"></span></div>
    <div class="row"><b>Order</b><span class="plain">#12345 shipped</span></div>
  </div>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
await page.setContent(html);
const out = join(root, 'public', 'social-preview.png');
await page.screenshot({ path: out });
await browser.close();
console.log(`Wrote ${out}`);
