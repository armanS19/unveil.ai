# unveil.ai

A Chrome extension that notices when you're on a Terms of Service or Privacy Policy page — or about to click "I agree" — reads the document, and quietly surfaces the clauses that actually matter: data selling, forced arbitration, auto-renewal traps, content ownership grabs, broad liability waivers.

Calm, precise, dismissible. It never blocks or intercepts your click — it just makes sure you saw what you were agreeing to.

## What this is / isn't

**It is** an informational tool that helps you notice concerning clauses faster than skimming forty pages of legalese. Each finding is one plain-English sentence with a severity marker (◇ *notable* / ◆ *concerning*), and a benign document is reported as benign — the extension doesn't manufacture concerns to seem useful.

**It is not** legal advice, and it doesn't replace reading the actual document for anything important. LLM analysis can miss subtle clauses or occasionally flag something that turns out to be standard. Treat it as a well-read friend pointing at paragraphs, not a lawyer.

## Privacy

- The only data that ever leaves your browser is **the text of the legal document you're viewing** (plus its page title and URL), sent directly to the Google Gemini API for analysis.
- There is **no backend**. Nothing is collected, logged, or transmitted to us — there is no "us" to transmit to.
- Analysis results are cached in `chrome.storage.local` **on your device** for 30 days so revisiting a page is instant and free.
- The extension requests the minimum permissions: `storage` (key + cache) and host access to `generativelanguage.googleapis.com`.

## API key handling

You bring your own Google Gemini API key (create a free one in [Google AI Studio](https://aistudio.google.com/apikey)) and paste it into the extension's settings page once.

- Stored in `chrome.storage.local`, on this device only.
- Never hardcoded, never bundled, never transmitted anywhere except directly to `generativelanguage.googleapis.com`.
- Only the background service worker touches the key — it never enters page context.

For a prototype, bring-your-own-key is the honest architecture: a shared key would require a backend with billing and abuse protection (see "At scale" below).

## Install (unpacked)

```sh
npm install
npm run build
```

Then in Chrome: `chrome://extensions` → enable **Developer mode** → **Load unpacked** → select the `dist/` folder. Open the extension's options page and save your API key.

`npm run dev` gives a hot-reloading dev build via `@crxjs/vite-plugin`.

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
- **Cache keyed by normalized URL with a 30-day expiry** — ToS pages change rarely, so stale-result risk is low and the API cost of revisits drops to zero. "Re-analyze" in the popup bypasses the cache.
- **Structured outputs, not prompt-and-pray** — the model is constrained to a JSON schema, so the UI never parses free text.
- **Never interferes with the click** — the overlay positions itself away from the detected agree button, is one click to dismiss, and respects `prefers-reduced-motion`.

## What I'd do differently at scale

- **A lightweight backend proxy** so users don't need their own API key — with per-user rate limiting, usage caps, and abuse protection (the reasons a shared key is out of scope for a prototype).
- **A shared community cache** of analyses for popular ToS pages (most people agree to the same hundred documents), with licensing/consent questions answered first.
- **Accuracy benchmarking** — a labeled test set of known-bad clauses to measure recall/precision per model and prompt revision, instead of anecdotal spot checks.
- **Change tracking** — "this company's terms changed since you last agreed," which needs durable storage and diffing.
- Multi-language support and Chrome Web Store review hardening.

## Testing notes

Verified against real pages by loading unpacked and checking the console detection logs (`[unveil.ai] detection`), then the overlay:

- a major streaming service's Terms of Use (URL + strong text shape → detected)
- a SaaS signup page with an "I agree to the Terms" checkbox (button + weak text → detected)
- a documentation site and a news article (no signals → silent, no API call)

## Stack

Manifest V3 · TypeScript (no framework) · Vite + `@crxjs/vite-plugin` · Google Gemini API (`gemini-2.5-flash-lite` on the free tier, structured JSON output via `responseSchema`), called directly over `fetch` — no SDK, so the bundle stays tiny
