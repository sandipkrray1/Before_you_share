/**
 * All in-app help text lives here so the Help menu, the Help dialog and the
 * tests share one source. Plain data only — no personal information.
 */

export type HelpTopic = 'start' | 'buttons' | 'manual' | 'navigate' | 'shortcuts' | 'demos' | 'privacy' | 'about';

/** What the Help dialog should show: a topic and, optionally, a section/demo inside it. */
export interface HelpTarget {
  topic: HelpTopic;
  anchor?: string;
}

export const HELP_TOPICS: { id: HelpTopic; title: string }[] = [
  { id: 'start', title: 'Getting started' },
  { id: 'buttons', title: 'Buttons and features' },
  { id: 'manual', title: 'Manual selection' },
  { id: 'navigate', title: 'Finding a particular cover' },
  { id: 'shortcuts', title: 'Keyboard shortcuts' },
  { id: 'demos', title: 'Demo videos' },
  { id: 'privacy', title: 'Privacy' },
  { id: 'about', title: 'About the app' },
];

export function topicTitle(id: HelpTopic): string {
  return HELP_TOPICS.find((t) => t.id === id)?.title ?? 'Help';
}

// ---------------------------------------------------------------------------
// Getting started
// ---------------------------------------------------------------------------

export const GETTING_STARTED: { title: string; text: string }[] = [
  {
    title: 'Open a screenshot',
    text: 'Click “Choose an image”, drag a file onto the page, or paste a screenshot with Ctrl+V (⌘V on a Mac). PNG, JPG and JPEG files are supported.',
  },
  {
    title: 'Scan for private details',
    text: 'Click “Scan image”. The app reads the text on your device and suggests covers for email addresses, phone numbers and account numbers.',
  },
  {
    title: 'Review the suggestions',
    text: 'Each suggestion appears on the image and in the “Areas to cover” list. Untick anything that is not private, or remove it.',
  },
  {
    title: 'Cover anything else by hand',
    text: 'With “Draw cover” selected, drag a rectangle over names, addresses, faces, account numbers or anything else you want hidden.',
  },
  {
    title: 'Preview',
    text: 'Click “Preview” to see exactly what will be downloaded. Automatic detection may miss details, so check carefully.',
  },
  {
    title: 'Download',
    text: 'Click “Download PNG”. The covered pixels are replaced in the new file, which is saved as yourfile_cleaned.png. The original file is never changed.',
  },
];

// ---------------------------------------------------------------------------
// Buttons and features
// ---------------------------------------------------------------------------

export interface ButtonHelp {
  name: string;
  description: string;
}

export interface ButtonGroup {
  id: string;
  title: string;
  intro?: string;
  items: ButtonHelp[];
}

export const BUTTON_GROUPS: ButtonGroup[] = [
  {
    id: 'upload',
    title: 'Opening an image',
    intro: 'Shown on the start screen before an image is open.',
    items: [
      { name: 'Choose an image', description: 'Opens your file picker so you can pick a PNG, JPG or JPEG screenshot.' },
      { name: 'Drag and drop', description: 'Drop an image file anywhere on the upload area (or on the editor to replace the current image).' },
      { name: 'Paste', description: 'Press Ctrl+V (⌘V on a Mac) to open an image that is on your clipboard, such as a fresh screenshot.' },
    ],
  },
  {
    id: 'scan',
    title: 'Scanning',
    intro: 'The bar above the image controls automatic detection.',
    items: [
      { name: 'Scan image', description: 'Reads the text in the image on this device and suggests covers for email addresses, phone numbers and account numbers.' },
      { name: 'Cancel scan', description: 'Stops a scan that is in progress. Covers you already have are not changed.' },
      {
        name: 'Scan again',
        description:
          'Runs detection again on the same image. Manual covers are kept, and suggestions you removed are not added back.',
      },
      { name: 'Retry scan', description: 'Appears if text recognition failed. Tries the scan again.' },
      { name: 'Progress bar', description: 'Shows how far the scan has got. The first scan also loads the text-recognition engine.' },
    ],
  },
  {
    id: 'tools',
    title: 'Tool modes',
    intro: 'Choose what dragging on the image does. The active tool is marked with a tick.',
    items: [
      {
        name: 'Select',
        description: 'Click a cover to highlight it, drag it to move it, and drag its corner or edge handles to resize it.',
      },
      { name: 'Draw cover', description: 'Drag on the image to draw a new cover rectangle. This is the default tool.' },
      { name: 'Pan', description: 'Drag to move around the image when you are zoomed in. You can also hold the middle mouse button.' },
    ],
  },
  {
    id: 'zoom',
    title: 'Zoom and view',
    items: [
      { name: '− (Zoom out)', description: 'Makes the image smaller on screen.' },
      { name: '+ (Zoom in)', description: 'Makes the image larger on screen so you can cover small text precisely.' },
      { name: 'Zoom level', description: 'Shows the current zoom as a percentage of the real image size.' },
      { name: 'Fit', description: 'Shows the whole image in the editor again.' },
      {
        name: 'Mouse wheel and touch',
        description:
          'Scroll to move around the image, Ctrl+scroll (⌘+scroll on a Mac) to zoom. On a touch screen, pinch with two fingers to zoom and pan.',
      },
    ],
  },
  {
    id: 'history',
    title: 'Undo, redo and reset',
    items: [
      { name: 'Undo', description: 'Reverses your last change, such as drawing, moving, removing or ticking a cover.' },
      { name: 'Redo', description: 'Puts back a change you undid.' },
      {
        name: 'Reset',
        description: 'Removes every cover and suggestion so you can start again. You can still undo it.',
      },
    ],
  },
  {
    id: 'colour',
    title: 'Cover colour',
    intro: 'Covers are solid blocks that completely replace the pixels underneath.',
    items: [
      { name: 'Black, White and Grey', description: 'Choose the colour used for every cover. Black is the default.' },
      { name: 'Custom colour', description: 'Opens a colour picker so you can match a cover to the screenshot background.' },
    ],
  },
  {
    id: 'list',
    title: 'Areas to cover list',
    intro: 'The panel beside the image lists every cover. Only ticked items are covered in the download.',
    items: [
      { name: 'Select all', description: 'Ticks every item so all of them will be covered.' },
      { name: 'Deselect all', description: 'Unticks every item. Nothing will be covered until you tick items again.' },
      {
        name: 'Checkbox',
        description: 'Ticked means “Will be covered”. Unticked means the area stays visible but remains in the list.',
      },
      {
        name: 'Show',
        description: 'Highlights that cover on the image and moves the view to it, even when you are zoomed in. Click again to un-highlight.',
      },
      { name: 'Remove', description: 'Deletes the cover. A removed suggestion is not added back by “Scan again”.' },
      {
        name: 'OCR text confidence',
        description:
          'How sure the text reader was about the characters. It does not tell you whether the text is sensitive.',
      },
      {
        name: 'Masked snippet',
        description: 'Suggestions show a partly hidden version of the text (for example j•••@e•••.com) so the list itself does not reveal it.',
      },
    ],
  },
  {
    id: 'output',
    title: 'Preview, download and image',
    items: [
      { name: 'Preview', description: 'Opens the cleaned image exactly as it will be downloaded, with covers burned in.' },
      { name: 'Download PNG', description: 'Saves the cleaned image as yourfile_cleaned.png. The original file on your device is not changed.' },
      { name: 'Close preview', description: 'Returns to the editor so you can make more changes.' },
      { name: 'Replace image', description: 'Opens a different image. The current image, covers and scan results are discarded.' },
      { name: 'Clear image', description: 'Removes the image and all covers from the page and returns to the start screen.' },
    ],
  },
  {
    id: 'help',
    title: 'Help menu',
    items: [
      { name: 'Help', description: 'Opens this guide, the keyboard shortcuts and the demo videos. Press F1 or ? to open it at any time.' },
    ],
  },
];

// ---------------------------------------------------------------------------
// Manual selection
// ---------------------------------------------------------------------------

export const MANUAL_STEPS: string[] = [
  'Open your screenshot.',
  'Make sure “Draw cover” is selected in the toolbar (it has a tick when active).',
  'Zoom in with “+” if the text is small, so you can cover it precisely.',
  'Press and hold on one corner of the area you want hidden, drag to the opposite corner, then release.',
  'The cover appears on the image and under “Manual covers” in the list, ticked and ready to be covered.',
  'To adjust it, choose “Select”, click the cover, then drag it to move it or drag a handle on its corners or edges to resize it.',
  'Repeat for everything else that should be hidden, then use “Preview” to check the result.',
];

export const MANUAL_TIPS: string[] = [
  'Cover a little beyond the edges of the text — partly visible letters can sometimes be guessed.',
  'With a cover highlighted, the arrow keys nudge it by 1 pixel (hold Shift for 10 pixels) while the image has keyboard focus.',
  'Press Delete or Backspace to remove the highlighted cover, or Esc to cancel a drag that is in progress.',
  'On a touch screen, drag with one finger to draw, and pinch with two fingers to zoom.',
  'Very small drags (a few pixels) are ignored so a click does not create an accidental cover.',
];

// ---------------------------------------------------------------------------
// Finding a particular cover
// ---------------------------------------------------------------------------

export const NAVIGATE_STEPS: string[] = [
  'Find the item in the “Areas to cover” list. Suggestions show their type (Email address, Phone number or Account number) and a masked snippet; manual covers are numbered.',
  'Click “Show” next to it. The cover is highlighted on the image and the view moves to it, even if you were zoomed in elsewhere.',
  'To go the other way, choose the “Select” tool and click a cover on the image — its entry is highlighted in the list.',
  'Click “Show” again, or press Esc, to remove the highlight. Click “Fit” to see the whole image again.',
];

// ---------------------------------------------------------------------------
// Keyboard shortcuts
// ---------------------------------------------------------------------------

export function shortcutList(isMac: boolean): { keys: string; action: string }[] {
  return [
    { keys: 'F1 or ?', action: 'Open Help' },
    { keys: isMac ? '⌘V' : 'Ctrl+V', action: 'Paste an image from the clipboard' },
    { keys: isMac ? '⌘Z' : 'Ctrl+Z', action: 'Undo' },
    { keys: isMac ? '⇧⌘Z' : 'Ctrl+Y or Ctrl+Shift+Z', action: 'Redo' },
    { keys: 'Delete / Backspace', action: 'Remove the highlighted cover' },
    { keys: 'Esc', action: 'Cancel a drag, remove the highlight, or close a dialog' },
    { keys: 'Arrow keys', action: 'Nudge the highlighted cover by 1 pixel (when the image has focus)' },
    { keys: 'Shift + arrow keys', action: 'Nudge the highlighted cover by 10 pixels' },
    { keys: isMac ? '⌘ + scroll' : 'Ctrl + scroll', action: 'Zoom in or out at the pointer' },
    { keys: 'Scroll', action: 'Move around the image' },
    { keys: 'Tab / Shift+Tab', action: 'Move between buttons and list items' },
  ];
}

// ---------------------------------------------------------------------------
// Privacy and about
// ---------------------------------------------------------------------------

export const PRIVACY_POINTS: string[] = [
  'Images stay on your device. Opening, text recognition, covering and export all run inside this browser tab.',
  'Nothing you add is uploaded, stored in the browser, or sent to any AI or analytics service.',
  'The first scan downloads the text-recognition engine and English language data (about 7 MB) from this website — not your image.',
  'Covers replace pixels in the downloaded file; the hidden content is not kept underneath, and the PNG carries no camera or location metadata.',
  'Clearing the image removes it from this page, but browsers do not guarantee that memory is wiped immediately.',
  'Automatic detection only looks for email addresses, phone numbers and account numbers and can miss things. Always check the preview before sharing.',
];

export const ABOUT = {
  name: 'Before You Share',
  tagline: 'Hide private details before sharing screenshots.',
  description:
    'Before You Share helps you cover email addresses, phone numbers and anything else private in a screenshot before you send or post it. It finds likely email addresses, phone numbers and account numbers automatically, lets you draw your own covers, and exports a new PNG with those areas permanently replaced.',
  facts: [
    { label: 'Works with', value: 'PNG, JPG and JPEG images' },
    { label: 'Detects automatically', value: 'Email addresses, phone numbers and labelled account numbers in English text' },
    { label: 'Text recognition', value: 'Tesseract.js (open source), running on your device' },
    { label: 'Account needed', value: 'No — there is no sign-in, server or tracking' },
  ],
  limitations:
    'Text recognition can misread small, blurry, stylised or low-contrast text, and detection does not look for names, addresses, faces, or account numbers that have no label such as “Account” or “A/c” next to them. Cover those manually and always check the preview.',
};

// ---------------------------------------------------------------------------
// Demo videos
// ---------------------------------------------------------------------------

export interface DemoVideo {
  id: string;
  title: string;
  summary: string;
  steps: string[];
}

/** Each demo is a silent screen recording at public/demo/<id>.webm made with fake data. */
export const DEMO_VIDEOS: DemoVideo[] = [
  {
    id: 'upload',
    title: 'How to upload an image',
    summary: 'Open a screenshot in the editor.',
    steps: [
      'Click “Choose an image”.',
      'Pick a PNG or JPG file in the file picker.',
      'The image opens in the editor. You can also drag and drop a file or paste with Ctrl+V.',
    ],
  },
  {
    id: 'scan',
    title: 'How to scan an image for covers',
    summary: 'Find email addresses, phone numbers and account numbers automatically.',
    steps: [
      'Click “Scan image”.',
      'Wait for the progress bar (you can cancel at any time).',
      'Suggested covers appear on the image and in the “Possible sensitive information” list, ticked and ready.',
    ],
  },
  {
    id: 'rescan',
    title: 'How to rescan an image',
    summary: 'Run detection again without losing your own work.',
    steps: [
      'After a scan, click “Scan again”.',
      'Manual covers you drew are kept.',
      'Suggestions you removed are not added back.',
    ],
  },
  {
    id: 'clear',
    title: 'How to clear the image',
    summary: 'Remove the screenshot and all covers from the page.',
    steps: ['Click “Clear image” in the toolbar.', 'The page returns to the start screen with nothing kept.'],
  },
  {
    id: 'remove-cover',
    title: 'How to remove a cover from text',
    summary: 'Keep text visible that does not need hiding.',
    steps: [
      'Untick an item in the list to leave that text visible (it stays in the list).',
      'Or click “Remove” to delete the cover entirely.',
      'Or choose “Select”, click the cover on the image and press Delete.',
      'Use “Undo” if you change your mind.',
    ],
  },
  {
    id: 'manual-cover',
    title: 'How to make a manual cover',
    summary: 'Hide anything the scan did not find.',
    steps: [
      'Make sure “Draw cover” is selected.',
      'Drag a rectangle over the area to hide.',
      'The cover is listed under “Manual covers”. Drag its handles to adjust the size.',
    ],
  },
  {
    id: 'move-resize',
    title: 'How to move and resize a cover',
    summary: 'Adjust a cover so it fits exactly.',
    steps: [
      'Choose the “Select” tool and click a cover.',
      'Drag the cover to move it.',
      'Drag a corner or edge handle to resize it. Arrow keys nudge it by a pixel.',
    ],
  },
  {
    id: 'navigate',
    title: 'How to navigate to a particular cover',
    summary: 'Jump straight to a cover, even when zoomed in.',
    steps: [
      'Click “Show” next to an item in the list.',
      'The view moves to that cover and highlights it.',
      'With “Select”, clicking a cover on the image highlights it in the list. Click “Fit” to see everything again.',
    ],
  },
  {
    id: 'zoom-pan',
    title: 'How to zoom and pan',
    summary: 'Get close to small text and move around the image.',
    steps: [
      'Click “+” and “−” to zoom, or Ctrl+scroll on the image.',
      'Choose “Pan” and drag to move around.',
      'Click “Fit” to see the whole image again.',
    ],
  },
  {
    id: 'undo-redo',
    title: 'How to undo, redo and reset',
    summary: 'Step back through your changes.',
    steps: ['Click “Undo” to reverse the last change.', 'Click “Redo” to put it back.', 'Click “Reset” to remove every cover at once.'],
  },
  {
    id: 'cover-colour',
    title: 'How to change the cover colour',
    summary: 'Match covers to your screenshot.',
    steps: ['Click the Black, White or Grey swatch, or choose a custom colour.', 'Every cover uses the chosen colour, in the editor and in the download.'],
  },
  {
    id: 'download',
    title: 'How to download the cleaned image',
    summary: 'Preview and save the covered screenshot.',
    steps: [
      'Click “Preview” and check that everything private is covered.',
      'Click “Download PNG”.',
      'The file is saved as yourfile_cleaned.png. The original is not changed.',
    ],
  },
];

export const DEMO_BASE_PATH = 'demo/';

export function demoVideoUrl(id: string): string {
  return `${import.meta.env.BASE_URL}${DEMO_BASE_PATH}${id}.webm`;
}
