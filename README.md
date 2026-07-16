# unveil.ai

**See what you're agreeing to before you click "I agree"**

[![Manifest V3](https://img.shields.io/badge/Manifest-V3-black?style=flat-square&logo=googlechrome)](https://developer.chrome.com/docs/extensions/mv3/intro/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.6-blue?style=flat-square&logo=typescript)](https://www.typescriptlang.org/)
[![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=flat-square&logo=vite)](https://vitejs.dev/)
[![Gemini](https://img.shields.io/badge/Google%20Gemini-2.5%20Flash%20Lite-4285F4?style=flat-square&logo=googlegemini)](https://ai.google.dev/)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow?style=flat-square)](LICENSE)

<!-- TODO: Add demo screenshot or GIF here -->
<!-- ![unveil.ai Demo](./public/demo.gif) -->

## About

unveil.ai is a Chrome extension that notices when you're on a Terms of Service or Privacy Policy page — or about to click "I agree" — reads the document, and quietly surfaces the clauses that actually matter: data selling, forced arbitration, auto-renewal traps, content ownership grabs, broad liability waivers. Calm, precise, dismissible. It never blocks or intercepts your click; it just makes sure you saw what you were agreeing to.

**What this is / isn't:** it's an informational tool that helps you notice concerning clauses faster than skimming forty pages of legalese — not legal advice, and not a replacement for reading the actual document when it matters. A benign document is reported as benign; it doesn't manufacture concerns to seem useful.

## Features

- **Layered Page Detection** - Combines URL patterns, "I agree" button proximity, and legal-text shape so it fires on real ToS/privacy pages, not cookie banners
- **Plain-English Clause Analysis** - AI reads the document and surfaces 3-5 genuinely concerning clauses, each a single sentence a non-lawyer instantly understands
- **Considered Severity Marking** - Findings are marked *notable* or *concerning* with a quiet diamond glyph, not an alarmist red/yellow/green
- **Inline Overlay** - A calm, dismissible card appears near the detected agree button, never covering it, respecting `prefers-reduced-motion`
- **Toolbar Popup** - Manual fallback trigger with the same result, plus "Analyze anyway" and "Re-analyze"
- **Local Result Caching** - Results are cached per URL for 30 days, so revisiting a page is instant and free

## Tech Stack

| Category | Technologies |
|----------|-------------|
| Platform | Chrome Extension, Manifest V3 |
| Language | TypeScript (no framework) |
| Build | Vite, `@crxjs/vite-plugin` |
| Content extraction | DOM heuristics (`document.body.innerText`, semantic containers) |
| AI | Google Gemini (`gemini-2.5-flash-lite`, free tier, structured JSON output) |
| Storage | `chrome.storage.local` (API key + 30-day result cache) |

## Getting Started

### Prerequisites

- Node.js 18+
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

## API Key Setup

unveil.ai has no backend — you bring your own free Google Gemini API key, entered once via the extension's settings page.

1. Create a key at [Google AI Studio](https://aistudio.google.com/apikey) (free tier, no billing required).
2. Open the unveil.ai options page and paste it in.

The key is stored in `chrome.storage.local` on your device only. It is never hardcoded, bundled, or transmitted anywhere except directly to `generativelanguage.googleapis.com`, and only the background service worker ever touches it.

## Privacy

- The only data that leaves your browser is the text of the legal document you're viewing (plus its page title and URL), sent directly to the Gemini API for analysis.
- There is no backend — nothing is collected, logged, or transmitted to anyone else.
- Analysis results are cached locally for 30 days so repeat visits cost nothing.
- Permissions are minimal: `storage`, and host access to `generativelanguage.googleapis.com`.

## Architecture

```
User visits a page
  │
  ▼
content script (document_idle)
  │  layered detection — no single weak signal fires alone:
  │    URL pattern (terms|privacy|tos|legal…)      → 2 pts
  │    visible "I agree"/"Accept" button           → 2 pts
  │    legal text shape (length + phrase density)  → 1–3 pts
  │  detected when score ≥ 3; consent modals caught by a
  │  short-lived MutationObserver after page load
  │
  ▼
extract main document text
  │  <main>/<article>/densest block heuristic, normalized,
  │  capped at 48K chars
  │
  ▼
background service worker  ──►  chrome.storage.local cache
  │  cache hit (≤30 days)?  ──►  instant result, no API call
  │  miss: Gemini API (gemini-2.5-flash-lite) with a structured
  │  JSON responseSchema: { concerning, documentType, verdict,
  │  bullets: [{ text, severity: notable|concerning }] }
  │
  ▼
inline overlay (shadow DOM, near the agree button, never covering it)
toolbar popup (manual fallback: status, "Analyze anyway", re-analyze)
```

Key decisions:

- **Layered heuristics instead of one signal** — URL matching alone flags privacy *settings* pages; button detection alone flags every cookie banner. Requiring two signals (or one very strong text signal) cuts both false positives and false negatives without an ML classifier.
- **Cache keyed by normalized URL with a 30-day expiry** — ToS pages change rarely, so stale-result risk is low and the API cost of revisits drops to zero.
- **Structured outputs, not prompt-and-pray** — the model is constrained to a JSON schema, so the UI never parses free text.
- **Never interferes with the click** — the overlay positions itself away from the detected agree button, is one click to dismiss, and respects `prefers-reduced-motion`.

## Project Structure

```
unveil.ai/
├── src/
│   ├── background/   # Service worker: Gemini API calls, message routing, cache
│   ├── content/       # Detection, extraction, and inline overlay
│   ├── options/       # Settings page (API key management)
│   ├── popup/         # Toolbar popup UI
│   └── shared/        # Shared types, storage helpers, design tokens
├── manifest.config.ts # Manifest V3 definition (@crxjs/vite-plugin)
└── public/            # Icons and static assets
```

## What I'd Do Differently at Scale

- A lightweight backend proxy so users don't need their own API key, with per-user rate limiting and abuse protection
- A shared community cache of analyses for popular ToS pages, with licensing/consent questions answered first
- Accuracy benchmarking against a labeled test set of known-bad clauses
- Change tracking — "this company's terms changed since you last agreed"
- Multi-language support and Chrome Web Store review hardening

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
