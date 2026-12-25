# unveil.ai

**See what you're agreeing to before you click "I agree"**

[![Manifest V3](https://img.shields.io/badge/Manifest-V3-black?style=flat-square&logo=googlechrome)](https://developer.chrome.com/docs/extensions/mv3/intro/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite)](https://vitejs.dev/)
[![Gemini](https://img.shields.io/badge/Google%20Gemini-Flash--Lite-4285F4?style=flat-square&logo=googlegemini)](https://ai.google.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow?style=flat-square)](LICENSE)

![The unveil.ai overlay beside a terms of service page. It lists three concerning clauses, with one open to show its quoted wording.](docs/overlay.png)

*Sample document and findings.*

## About

unveil.ai is a Chrome extension that notices when you're on a Terms of Service or Privacy Policy page — or about to click "I agree" — reads the document, and quietly surfaces the clauses that actually matter: data selling, forced arbitration, auto-renewal traps, content ownership grabs, broad liability waivers. Calm, precise, dismissible. It never blocks or intercepts your click; it just makes sure you saw what you were agreeing to.

**What this is / isn't:** it's an informational tool that helps you notice concerning clauses faster than skimming forty pages of legalese — not legal advice, and not a replacement for reading the actual document when it matters. A benign document is reported as benign; it doesn't manufacture concerns to seem useful.

## Features

- **Finds legal pages on its own.** Combines legal wording with the URL, title and "I agree" buttons. Text is only ever sent when the page itself contains legal wording, so cookie banners and account settings pages don't trigger it.
- **Shows its evidence.** Each finding is one plain sentence plus the clause's exact wording. Quotes are checked against the document, and "Show in page" jumps to the clause and marks it.
- **Two clear risk levels.** *Concerning* and *Worth knowing*, told apart by shape, word and colour.
- **Overlay that stays out of the way.** Keeps clear of the agree button, minimizes to a small pill, and works from the keyboard.
- **Popup for manual control.** Review a page that wasn't detected, or run a review again.
- **Asks first, if you prefer.** Automatic review can be turned off in settings.
- **Saves results for 30 days.** Going back to a document is instant, and an edited document is always reviewed again.

## Tech Stack

| Category | Technologies |
|----------|-------------|
| Platform | Chrome Extension, Manifest V3 |
| Language | TypeScript (no framework) |
| Build | Vite, `@crxjs/vite-plugin` |
| Content extraction | DOM walk that skips menus and footers but keeps collapsed sections |
| AI | Google Gemini (`gemini-2.5-flash-lite`, falling back to `gemini-3.5-flash-lite`), structured JSON output |
| Tests | Vitest (unit), Playwright (the built extension in Chromium), type-aware ESLint |
| Storage | `chrome.storage.local` (API key + 30-day result cache) |

## Getting Started

### Prerequisites

- Node.js 22.13+
- npm
- A free Google Gemini API key

### Installation

1. Clone the repository:
```bash
git clone https://github.com/armanS19/unveil.ai.git
cd unveil.ai
```

2. Install dependencies:
```bash
npm install
```

3. Build the extension:
```bash
npm run build
```

4. Load it in Chrome: go to `chrome://extensions`, enable **Developer mode**, click **Load unpacked**, and select the `dist/` folder.

5. Open the extension's options page and paste your Gemini API key (see below).

`npm run dev` gives a hot-reloading dev build via `@crxjs/vite-plugin`.

### Checks

```bash
npm run lint
npm run typecheck
npm test                          # unit tests
npx playwright install chromium   # once
npm run build && npm run test:e2e # browser tests against dist/
npm run check                     # all of the above
```

Tests never call the real Gemini API or real websites.

## API Key Setup

unveil.ai has no backend — you bring your own free Google Gemini API key, entered once via the extension's settings page.

1. Create a key at [Google AI Studio](https://aistudio.google.com/apikey) (free tier, no billing required).
2. Open the unveil.ai options page and paste it in.

Both of Google's key formats work (`AIza…` and the newer `AQ.…`). The settings page checks the key with Google when you save it.

The key is stored, unencrypted, in `chrome.storage.local` on your device. It is sent only to `generativelanguage.googleapis.com`, in a request header, and storage is locked so that code running in web pages can't read it.

## Privacy

- When a page is reviewed, its text, title and address (without the query string) go straight from your browser to the Gemini API. There is no unveil.ai server.
- By default this happens as soon as a legal document is detected. Turn off automatic review in settings to be asked first.
- Google's terms for your key apply to that text. On the free tier, Google may use it to improve its products.
- Saved results are keyed by a hash of the document. The pages you visit are not recorded.
- Permissions: `storage`, access to `generativelanguage.googleapis.com`, and a content script on all sites. The last one is broad, and Chrome warns about it at install. It is what makes automatic detection possible.

## Architecture

```
User visits a page
  │
  ▼
content script                                   src/content
  │  detect.ts   legal wording (required)        1–3 pts
  │              + URL / title / agree button    2 pts each
  │              detected at 3 or more; rechecks while a page is
  │              still rendering and after in-app navigation
  │  extract.ts  document text, up to 200K characters
  │
  │  { type: "ANALYZE", text, … }
  ▼
service worker                                   src/background
  │  cache.ts    seen this exact text in 30 days? ──► saved result
  │  analyze.ts  Gemini request: timeout, retry, model fallback
  │  parse.ts    validate the answer, verify quotes, or fail
  │
  │  { ok: true, result } or { ok: false, error }
  ▼
overlay (closed shadow root)  and  popup         src/shared/views.ts
     both draw the same loading, result and error views
```

Key decisions:

- **Never reassure by accident.** A missing or malformed answer becomes an error, not "nothing found". If a document was too long to read in full, the result says so.
- **Quotes are verified, not trusted.** A quote is shown only if that wording is really in the document. This catches one kind of model mistake; the explanation beside it can still be wrong.
- **Cache by content, not address.** Hashing the text means changed terms can't show an old result, and no browsing record is stored. The cost is an extra request if a page's text varies between visits.
- **The document is untrusted input.** It is wrapped and labelled as data in the prompt, and model output is only ever inserted as text. This reduces prompt injection but can't rule it out.
- **Every failure has a code.** The service worker reports codes and `shared/errors.ts` holds the wording and next step for each, so nothing ends in an endless spinner.

## Project Structure

```
unveil.ai/
├── src/
│   ├── background/   # Service worker: Gemini API calls, message routing, cache
│   ├── content/       # Detection, extraction, and inline overlay
│   ├── options/       # Settings page (API key management)
│   ├── popup/         # Toolbar popup UI
│   └── shared/        # Types, storage, error copy, shared views, design tokens
├── tests/
│   ├── unit/          # Vitest
│   └── e2e/           # Playwright, running the built extension
├── manifest.config.ts # Manifest V3 definition (@crxjs/vite-plugin)
└── public/            # Icons and static assets
```

## Known Limits

- English only: detection looks for English legal phrases.
- PDFs, and documents inside frames or shadow DOM, can't be read.
- Findings come from a language model. It can miss clauses or misjudge them, and accuracy hasn't been measured yet.

## What I'd Do Differently at Scale

- A lightweight backend proxy so users don't need their own API key, with per-user rate limiting and abuse protection
- A shared community cache of analyses for popular ToS pages, with licensing/consent questions answered first
- Accuracy benchmarking against a labeled test set of known-bad clauses
- Change tracking — "this company's terms changed since you last agreed"
- Multi-language support and Chrome Web Store review hardening

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
