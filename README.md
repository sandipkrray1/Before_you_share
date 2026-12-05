# Before You Share

Hide private details before sharing screenshots.

Before You Share is a static web app that helps you cover sensitive information in a
screenshot before you share it. Everything happens in your browser: opening the image,
text recognition (OCR), covering and export. There is no backend, database, login, paid
API, analytics or tracking.

## Features (first release)

- One image at a time: **PNG, JPG, JPEG**. Drag and drop, file picker or paste.
- Validation: file type and magic bytes, a **10 MB** file-size limit and a **40 MP** decoded-pixel
  limit (both configurable). Corrupt images are rejected. EXIF orientation is applied.
- **Manual covering**: draw rectangles with mouse, pen or touch, then select, move, resize and
  delete them. Undo, redo and reset are available.
- Tools: **Select**, **Draw cover** and **Pan**. Zoom in, zoom out, fit to screen, Ctrl/⌘ + wheel
  zoom and two-finger pinch on touch screens.
- **Scan image** runs English OCR with Tesseract.js in a Web Worker. It shows progress and has
  Cancel and Retry buttons.
- **Automatic suggestions** for **email addresses**, **phone numbers** and **account numbers**.
  Phone detection is tuned for Indian mobile numbers, with conservative support for international
  numbers. Account numbers are found when they follow a label such as "Account", "A/c" or
  "Acct No.", on the same line or the next one. Suggestions are labelled "Possible sensitive
  information" and show only a masked snippet (for example `j•••@e•••.com`, `+91 ••••• •••10`
  or `•••••5656`). Each one has a checkbox and a Remove button,
  and there are Select all and Deselect all buttons.
- Solid covering colour, **black** by default. White, grey or a custom colour are also available.
- **Preview** shows the flattened cleaned image. **Download PNG** saves it as
  `{original_name}_cleaned.png`.
- Desktop and mobile layouts, keyboard shortcuts, accessible labels and live status messages.
- **Help menu** (top right, or press **F1** / **?**) with a guide to every button, manual selection,
  finding a particular cover, keyboard shortcuts, privacy and an About page. Its **Demo video**
  submenu plays short silent recordings of each feature (see [Help menu and demo videos](#help-menu-and-demo-videos)).
- **Show** in the list highlights a cover and moves the view to it, even when you are zoomed in.

Not included: PDF, batch processing, face, QR-code, name or address detection.

> Automatic detection is heuristic. It can miss details or flag text that is not private.
> **Check the preview before sharing.**

## Prerequisites

- **Node.js 20.19+ or 22.12+**, which includes npm. The project was developed and tested with
  Node 24.22 and npm 11.19. Download it from https://nodejs.org (the LTS version is fine).
- A modern browser: Chrome, Edge, Firefox or Safari.
- An internet connection for the first `npm install` only. The app itself needs no internet access.

The pinned library versions are listed in [requirements.txt](requirements.txt) for reference.
This is a Node.js project, so install it with `npm install`, not `pip`. `package.json` is the
source of truth.

## How to run the project

All commands below are run in a terminal (PowerShell on Windows) from the project folder.

### Step 1: Check that Node.js and npm are installed

```powershell
node -v
```

```powershell
npm -v
```

Each command should print a version number, such as `v24.22.1` and `11.19.1`. If you see
"not recognized", install Node.js from https://nodejs.org, then close and reopen the terminal.

### Step 2: Open the project folder

```powershell
cd C:\dev-projects\Before_You_Share
```

If you keep the project somewhere else, use that path instead. To get a fresh copy from GitHub
(needs [Git](https://git-scm.com)), clone it and then open the new folder:

```powershell
git clone https://github.com/sandipkrray1/Before_you_share.git C:\dev-projects\Before_You_Share
```

### Step 3: Install the dependencies

```powershell
npm install
```

This downloads every library listed in `package.json` into a `node_modules` folder. It takes a
minute or two and is only needed once, or again after `package.json` changes.

You may see a warning that `tesseract.js` has an install script that was not run. You can ignore
it: that script only prints a funding message and the app does not need it.

### Step 4 (optional): Change the settings

The defaults (10 MB file limit, 40 MP pixel limit, black covers) work without any setup. To change
them, copy the example settings file and edit the copy:

```powershell
Copy-Item .env.example .env.local
```

The available settings are described in [Configuration](#configuration). Restart the app after
editing `.env.local`.

### Step 5: Start the app

```powershell
npm run dev
```

This copies the OCR files into `public/ocr/`, then starts a local development server. When the
terminal shows `Local: http://localhost:5173/`, open that address in your browser.

Leave the terminal open while you use the app. Press **Ctrl+C** in the terminal to stop it.

### Step 6: Use the app

1. Drag a screenshot onto the page, click **Choose an image**, or paste an image with Ctrl+V.
2. Click **Scan image** to look for email addresses, phone numbers and account numbers. The first scan loads the
   OCR engine, so it takes a few seconds longer than later scans.
3. Review the suggestions in the **Areas to cover** panel. Untick or remove any that are wrong.
4. Choose **Draw cover** and drag over anything else you want hidden. Use **Select** to move or
   resize a cover, and **Pan** or the zoom buttons to move around the image.
5. Click **Preview** and check the cleaned image carefully.
6. Click **Download PNG** to save it as `{original_name}_cleaned.png`.
7. Click **Clear image** when you are done.

Not sure what a button does? Click **Help** in the top-right corner (or press **F1**). Under
**Demo video** you can watch each feature being used.

### Step 7: Build the production version

```powershell
npm run build
```

This copies the OCR files, runs the TypeScript type check and writes the finished website to the
`dist/` folder. `dist/` is what you upload to a web host (see
[Deploying to static hosting](#deploying-to-static-hosting)).

### Step 8: Try the production version locally

```powershell
npm run preview
```

Open http://localhost:4173. This serves the `dist/` folder exactly as a real host would, with the
same security headers as production. Use it to check the built site before deploying. Press
**Ctrl+C** to stop it.

### Step 9: Run the tests

Run the type check:

```powershell
npm run typecheck
```

Run the unit tests (takes a few seconds):

```powershell
npm test
```

Before the first browser-test run, download the Chromium browser that Playwright uses:

```powershell
npx playwright install chromium
```

Run the browser tests (takes a few minutes; it builds the app and starts its own server on
port 4317):

```powershell
npm run test:e2e
```

Or run all three checks in order with one command:

```powershell
npm run test:all
```

What each test command covers:

- `npm test` runs the **Vitest** unit tests (`tests/unit`). They cover email, phone and account-number detection,
  match-to-box mapping across several OCR tokens, coordinate conversion, rectangle clamping and
  resizing, undo/redo, rescan and merge rules, Tesseract output normalisation, file validation,
  header sync, and the help content (every button documented, a video file for every demo).
- `npm run test:e2e` runs the **Playwright** tests (`e2e/`) on a desktop and a mobile (Pixel 7)
  Chromium profile. It builds with `--mode e2e` and serves the build with `vite preview`.
- `npm run test:all` runs the type check, then the unit tests, then the browser tests.

### Command summary

| Command | What it does |
| --- | --- |
| `npm install` | Install dependencies (once) |
| `npm run dev` | Start the app for development at http://localhost:5173 |
| `npm run build` | Build the production website into `dist/` |
| `npm run preview` | Serve the built `dist/` folder at http://localhost:4173 |
| `npm run typecheck` | Run the TypeScript type check |
| `npm test` | Run the unit tests |
| `npm run test:e2e` | Run the browser tests |
| `npm run test:all` | Type check, unit tests and browser tests |
| `npm run setup:ocr` | Copy the OCR files into `public/ocr/` again |
| `npm run demos:record` | Re-record the Help menu demo videos into `public/demo/` (takes a few minutes) |

### Troubleshooting

- **PowerShell says running scripts is disabled** (`npm.ps1 cannot be loaded`): run
  `npm.cmd` instead of `npm` (for example `npm.cmd install`), or allow local scripts for your user
  account with this command, then reopen the terminal:

  ```powershell
  Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
  ```

- **Port already in use**: start the dev server on another port:

  ```powershell
  npm run dev -- --port 5174
  ```

- **Scan fails, or `/ocr/...` files return 404**: the OCR files are missing from `public/ocr/`.
  Copy them again, then restart the app:

  ```powershell
  npm run setup:ocr
  ```

- **`npm install` fails behind a company proxy**: ask your IT team for the proxy address and set
  it with `npm config set proxy` and `npm config set https-proxy`.
- **Browser tests fail with "Executable doesn't exist"**: run `npx playwright install chromium`.

**Mocked and real OCR.** Most browser tests inject a deterministic OCR fixture
(`window.__BYS_OCR_FIXTURE__`). The app honours the fixture only when it is built with
`VITE_ENABLE_TEST_HOOKS=true` (the `e2e` mode, see `.env.e2e`), and the production build ignores
it. `e2e/real-ocr.spec.ts` injects no fixture: it runs **real Tesseract.js** on a synthetic image
under the production CSP and checks the following:

- the fake email and phone number are detected;
- no dark glyph pixels remain after covering;
- every request is a same-origin GET with no body;
- the OCR assets are loaded from `/ocr/`;
- nothing is written to IndexedDB;
- the console shows no errors.

Export tests decode the downloaded PNG and check **every pixel**:

- pixels inside a selected region are exactly the opaque cover colour;
- every other pixel is identical to the original;
- the dimensions equal the canonical image dimensions.

All test data is synthetic and fake.

## OCR assets (self-hosted)

The app does **not** load anything from a CDN at runtime. `scripts/copy-ocr-assets.mjs` runs
automatically before `dev`, `build` and `build:e2e`. You can also run it with `npm run setup:ocr`.
It copies these files from `node_modules` to `public/ocr/`, which is git-ignored and regenerated:

| File | Source package (pinned) |
| --- | --- |
| `ocr/worker.min.js` | `tesseract.js@7.0.0` |
| `ocr/core/tesseract-core-{relaxedsimd-,simd-,}lstm.wasm.js` | `tesseract.js-core@7.0.0` |
| `ocr/lang/eng.traineddata.gz` | `@tesseract.js-data/eng@1.0.0` (`4.0.0_best_int`) |

The script also writes `public/ocr/manifest.json` with the versions and SHA-256 hashes of these
files.

The engine is configured with explicit `workerPath`, `corePath` and `langPath` on the app's own
origin, `workerBlobURL: false` and `cacheMethod: 'none'`, so Tesseract.js does not store language
data in IndexedDB. Tesseract.js contains default CDN URLs in its code, but they are only used when
these paths are not set, and the CSP blocks them anyway.

**Network use:** the first time you scan, the browser downloads about 7 MB of OCR files from
**this website**: the worker, one WebAssembly core (about 3.9 MB) and the English data (about
2.9 MB). The normal HTTP cache may keep them. Image pixels and recognised text are never sent
anywhere. The app works offline only if these files are already cached by the browser. Offline
support is **not** implemented or claimed.

The first OCR scan also needs the CSP `script-src 'wasm-unsafe-eval'` to compile WebAssembly.

## Configuration

Copy `.env.example` to `.env.local` and edit it. All values are **public build-time settings**:
Vite compiles them into the JavaScript bundle, so anyone can read them. Never put secrets in
these files.

| Variable | Default | Meaning |
| --- | --- | --- |
| `VITE_MAX_FILE_SIZE_MB` | `10` | Maximum upload size in MB |
| `VITE_MAX_IMAGE_PIXELS` | `40000000` | Maximum decoded width × height |
| `VITE_OCR_MAX_DIMENSION` | `4000` | Longest edge of the copy sent to OCR. Small images are upscaled 2× and large ones downscaled, and boxes are mapped back to full resolution. |
| `VITE_DEFAULT_COVER_COLOR` | `#000000` | Default cover colour |
| `VITE_ENABLE_TEST_HOOKS` | unset | **Tests only.** Enables the OCR fixture hook. Never set it in production. |

## Deploying to static hosting

Run `npm run build` and upload the contents of `dist/`, including `dist/ocr/`, to any static host.
Serve the site over HTTPS. The security headers are defined once in `security-headers.json`, and a
unit test keeps the copies below in sync with it:

- **Netlify / Cloudflare Pages:** `public/_headers` is copied to `dist/_headers` and applied
  automatically.
- **Vercel:** `vercel.json` sets the same headers. Use build command `npm run build` and output
  directory `dist`.
- **GitHub Pages:** see [Publishing on GitHub Pages](#publishing-on-github-pages) below.
- **Other hosts without custom headers:** every production build also carries the CSP as a
  `<meta>` tag (without `frame-ancestors`, which browsers only accept as a header), so scripts,
  workers and network access stay locked to the site. To serve from a sub-path, set `BASE_PATH`
  when building (for example `BASE_PATH=/repo/`). OCR assets and demo videos follow it.
- **Nginx / Apache:** add each header from `security-headers.json` with `add_header` or
  `Header set`, and serve `.wasm.js` as `text/javascript` and `.gz` as `application/gzip`
  **without** `Content-Encoding`.

The header set is:

- a strict CSP: `default-src 'self'`, with no third-party origins and no `unsafe-inline`;
- `Referrer-Policy: no-referrer`;
- `X-Content-Type-Options: nosniff`;
- `X-Frame-Options: DENY` and `frame-ancestors 'none'`;
- COOP and CORP set to `same-origin`;
- a restrictive `Permissions-Policy`.

The dev server applies every header except the CSP, because Vite's hot reloading needs inline
scripts.

### Publishing on GitHub Pages

The repository includes `.github/workflows/deploy-pages.yml`. On every push to `main` it installs
the dependencies, runs the type check and unit tests, builds with `BASE_PATH=/Before_you_share/`,
and publishes `dist/` to GitHub Pages. If the type check or a test fails, nothing is published.

One-time setup: on GitHub open the repository's **Settings → Pages**, and under **Build and
deployment** set **Source** to **GitHub Actions**. After that, every push updates the site at
https://sandipkrray1.github.io/Before_you_share/ within a few minutes. Progress is shown on the
repository's **Actions** tab, where **Run workflow** also starts a deployment by hand.

GitHub Pages cannot send custom HTTP headers, so on Pages:

- the CSP comes from the `<meta>` tag, and `Referrer-Policy` from `<meta name="referrer">`;
- `frame-ancestors`, `X-Frame-Options`, COOP, CORP, `Permissions-Policy` and `nosniff` are not
  applied. Another site could show the app inside a frame. Images still never leave the visitor's
  browser.

For the full header set, use a host that supports headers (Netlify, Cloudflare Pages, Vercel) or a
proxy in front of Pages.

## Search engines and link previews

The page is set up so Google can understand it and shared links look good:

- `index.html` has a descriptive `<title>` and description, Open Graph and Twitter/X tags for link
  previews, and a short plain-text description inside `#root`, which crawlers can read without
  running JavaScript. The app replaces it as soon as it starts.
- At build time, `build/seo.ts` (through a Vite plugin) adds the canonical address, the preview
  image (`public/social-preview.png`, 1200×630), WebApplication structured data (JSON-LD),
  `sitemap.xml` and `robots.txt`. These need the public address in `SITE_URL`; the GitHub Pages
  workflow sets it automatically.
- To change the preview image, edit and run `node scripts/make-social-preview.mjs`. The same image
  can be uploaded as the repository's social preview under GitHub **Settings → General → Social
  preview**.

**Getting into Google search.** A new site is not listed until Google discovers it, which can take
days or weeks. To speed it up:

1. Open [Google Search Console](https://search.google.com/search-console), add a **URL prefix**
   property for `https://sandipkrray1.github.io/Before_you_share/`, and choose the **HTML tag**
   verification method.
2. Copy only the token from the tag, the part inside `content="…"`.
3. On GitHub open **Settings → Secrets and variables → Actions → Variables**, and add a repository
   variable named `GOOGLE_SITE_VERIFICATION` with that token.
4. Re-run the deployment (**Actions → Deploy to GitHub Pages → Run workflow**), then click
   **Verify** in Search Console.
5. In Search Console, submit `sitemap.xml` under **Sitemaps**, and use **URL Inspection → Request
   indexing** for the home page.

You can check whether Google has indexed the site by searching for
`site:sandipkrray1.github.io/Before_you_share`.

## Privacy behaviour

- Images are decoded into an in-memory `ImageBitmap`. They are never uploaded and never written to
  `localStorage`, `sessionStorage`, IndexedDB, cookies, the Cache API or a service worker. There is
  no service worker. A browser test checks that all of these are empty after a session.
- OCR runs in a same-origin Web Worker. The recognised text only exists in memory while the
  detectors run. Only the region boxes and **masked** snippets are kept, and raw text is never
  logged.
- No analytics, advertising, session replay, AI services or other third-party requests. The CSP
  `connect-src 'self'` enforces this in production.
- **Clear image** and **Replace image** do the following:
  - cancel any scan and terminate the OCR worker;
  - close the bitmap and revoke preview and download object URLs;
  - reset the findings, history and preview;
  - invalidate pending asynchronous work so that late results are ignored.
- The browser or operating system may keep data in memory until it is reclaimed. The app cannot
  guarantee secure erasure.
- Exports are re-encoded from a canvas, so they contain **no EXIF or other source metadata**.
  Covered pixels are **replaced** in the flattened bitmap, not hidden behind an overlay. After
  encoding, the app decodes the PNG again and checks the dimensions and sampled cover pixels before
  it offers the download.

## How rescanning works

- Manual covers are never changed by a scan.
- Previous automatic findings are replaced by the new results. A new finding that overlaps a
  previous one of the same category (IoU ≥ 0.5) keeps its ID and its selected or deselected state.
- Suggestions you **removed** are not added again on rescan. **Reset** clears this memory.
- New findings start out **selected for covering**.

## Known detection limitations

- OCR accuracy depends on resolution, contrast, fonts and backgrounds. Small, stylised, rotated,
  handwritten or low-contrast text may be missed or misread. A misread character can stop a match,
  for example `O` read instead of `0`.
- Only **email addresses**, **phone numbers** and **labelled account numbers** are detected. Names,
  addresses, card numbers, unlabelled account numbers, faces, QR codes, signatures and other
  identifiers must be covered by hand.
- Account-number detection needs a label directly before the number, or at the end of the line just
  above it: "Account", "Acct", "Acc", "A/c", or "AC No", optionally followed by "No", "Number", "#",
  "is" and separators such as `:`, `-` or `=`. The number must have 8–18 digits (spaces and
  hyphens allowed), or be partly masked (`XXXXXX5656`, `****5656`). Only the number is covered, not
  the label. A number with a label that appears as a phone number is listed once, as an account
  number.
- Phone detection is deliberately conservative:
  - Indian mobile numbers are recognised with +91, 0091, 0 or 91 prefixes and common groupings.
  - Other countries need an explicit `+` country code, the `(555) 123-4567` format, or a nearby
    keyword such as "Tel" or "Mobile".
  - Unusual formats, landlines without a prefix and numbers split across lines may be missed.
- Emails split across lines, obfuscated emails (`name [at] domain`) and some OCR spacing errors are
  not detected.
- When Tesseract provides no per-character boxes for part of a word, the box for that part is
  estimated proportionally. Bounded padding of 2–8 px is added to every automatic box.
- "OCR text confidence" is Tesseract's mean word confidence. It shows how sure the engine is about
  the characters, **not** whether the text is sensitive.

## Adding a new detection pattern

Each kind of private text has its own detector in `src/detect/` (`email.ts`, `phone.ts`,
`account.ts`). To add another, for example a customer ID:

1. Add the category and its label to `RegionCategory` and `CATEGORY_LABELS` in
   `src/editor/regions.ts`.
2. Create `src/detect/<name>.ts` modelled on `account.ts`: a regular expression, then
   `buildLineIndex`, `mapRangeToRect` and `padDetection` from `textIndex.ts` to turn each text match
   into a box on the image.
3. Add a masking function to `src/detect/mask.ts`, so the list never shows the raw value.
4. Call the detector in `src/detect/index.ts`, and drop overlapping matches from other detectors
   if needed.
5. Add unit tests in `tests/unit/` using fake values only, and update the wording that lists what
   the scan looks for (`src/App.tsx`, `src/components/FindingsPanel.tsx`,
   `src/help/helpContent.ts`, this README).

## Keyboard shortcuts

| Action | Windows / Linux | macOS |
| --- | --- | --- |
| Delete selected cover | Delete / Backspace | Delete |
| Cancel current drag / deselect | Esc | Esc |
| Undo | Ctrl+Z | ⌘Z |
| Redo | Ctrl+Y or Ctrl+Shift+Z | ⇧⌘Z |
| Nudge selected cover (image focused) | Arrows (Shift = 10 px) | Arrows |
| Open Help | F1 or ? | F1 or ? |

Shortcuts are ignored while a form control, such as a checkbox or the colour picker, has focus,
and editor shortcuts are ignored while the Help or Preview window is open.

## Help menu and demo videos

The **Help** button in the header opens a menu:

| Menu item | What it shows |
| --- | --- |
| Getting started | The six-step workflow from screenshot to download |
| Buttons and features › | A submenu with one entry per area (Opening an image, Scanning, Tool modes, Zoom and view, Undo/redo/reset, Cover colour, Areas to cover list, Preview/download, Help menu). Each entry opens the guide at that section, which describes every button there. |
| How to do manual selection | Step-by-step instructions and tips for drawing, moving and resizing covers |
| Finding a particular cover | How to use **Show**, the Select tool and **Fit** |
| Keyboard shortcuts | All shortcuts for Windows/Linux or macOS |
| Demo video › | A submenu of 12 silent videos: upload, scan, rescan, clear, remove a cover, make a manual cover, move and resize, navigate to a cover, zoom and pan, undo/redo/reset, cover colour, download |
| Privacy | What stays on your device and what the app downloads |
| About Before You Share | Purpose, version, technology and limitations |

The menu works with the mouse, touch and keyboard (Enter or ↓ to open, arrow keys to move,
→ / ← to open or close a submenu, Esc to close). All help text lives in
`src/help/helpContent.ts`.

The demo videos are WebM files in `public/demo/` (about 0.3–0.7 MB each). They are served from the
same website, so they work offline and under the strict Content Security Policy. They were
recorded from the real app by `scripts/record-demos.mjs`, which drives a headless Chromium with
Playwright. The script uses a generated "account settings" screenshot that contains **only fake
details** (`example.com` / `example.org` addresses, a dummy phone number and a dummy account number) and the deterministic
test OCR engine, so recordings are repeatable. The pointer and captions are drawn only in the
recording browser.

To re-record them after changing the UI (needs `npx playwright install chromium`):

```powershell
npm run demos:record
```

To re-record only some videos, build once and pass their ids:

```powershell
npm run build:e2e
```

```powershell
node scripts/record-demos.mjs scan download
```

The script compresses the recordings to VP9 with the ffmpeg that Playwright installs. Set
`FFMPEG` to use another ffmpeg, or `DEMO_NO_COMPRESS=1` to keep the raw recordings (larger).

## Project structure

```text
src/
  config.ts                 public build-time configuration
  image/                    file validation (magic bytes, header dimensions) and decoding
  editor/                   geometry and coordinate conversion, regions, undo/redo history
  state/editorStore.ts      editor reducer (undoable document plus focus)
  render/                   redaction rendering, PNG export, export verification
  ocr/                      Tesseract engine, test fixture engine, output normalisation, service
  detect/                   email, phone and account-number detectors, text-to-box mapping, masking
  components/               UI: upload area, toolbar, editor canvas, findings panel, preview,
                            Help menu and Help window
  help/helpContent.ts       all Help text, button descriptions and the demo video list
public/demo/                Help menu demo videos (WebM)
tests/unit/                 Vitest tests
e2e/                        Playwright tests
scripts/copy-ocr-assets.mjs copies the pinned OCR assets into public/ocr
scripts/record-demos.mjs    records the demo videos with Playwright
```

Coordinates are stored only in **canonical image pixels**, the decoded image after orientation.
The editor converts pointer positions using CSS pixels: canvas position, then pan offset, then
scale (display × zoom). The canvas backing store is scaled by `devicePixelRatio` for sharp
rendering, so the pixel ratio never affects stored coordinates.
