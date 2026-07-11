/**
 * The unveil.ai inline overlay — a small, calm card that appears near the
 * page's "I agree" button (never covering it) with the analysis result.
 *
 * Rendered inside a closed shadow root so page styles can't leak in and the
 * overlay can't disturb the page. Purely informational: it never blocks or
 * intercepts clicks, and is dismissible with one click.
 */
import type { AnalysisResult, AnalyzeError } from "../shared/types";

const HOST_TAG = "unveil-ai-overlay";
const DISMISS_KEY = "unveil-ai-dismissed";

const OVERLAY_CSS = `
:host {
  all: initial;
}
* {
  box-sizing: border-box;
}
.card {
  --ink: #182227;
  --ink-soft: #33424a;
  --slate: #5c6b73;
  --verdigris: #3e7c74;
  --verdigris-deep: #2f625c;
  --verdigris-light: #69bead;
  --porcelain: #f4f7f6;
  --hairline: #d9e0de;
  --madder: #a6472e;

  position: fixed;
  z-index: 2147483646;
  width: 372px;
  max-width: calc(100vw - 32px);
  max-height: min(70vh, 560px);
  display: flex;
  flex-direction: column;
  background: #ffffff;
  color: var(--ink);
  border: 1px solid var(--hairline);
  border-radius: 12px;
  box-shadow: 0 1px 2px rgba(24, 34, 39, 0.06), 0 12px 40px rgba(24, 34, 39, 0.18);
  font: 13px/1.5 "Segoe UI", "Avenir Next", "Helvetica Neue", system-ui, sans-serif;
  opacity: 0;
  transform: translateY(10px);
  transition: opacity 240ms cubic-bezier(0.2, 0.7, 0.3, 1),
              transform 240ms cubic-bezier(0.2, 0.7, 0.3, 1);
}
.card.visible {
  opacity: 1;
  transform: translateY(0);
}
.card.leaving {
  opacity: 0;
  transform: translateY(10px);
}
.card.bottom-right { right: 20px; bottom: 20px; }
.card.bottom-left  { left: 20px;  bottom: 20px; }
.card.top-right    { right: 20px; top: 20px; }
@media (prefers-reduced-motion: reduce) {
  .card { transition: none; transform: none; }
}

header {
  display: flex;
  align-items: center;
  gap: 9px;
  padding: 12px 14px;
  border-bottom: 1px solid var(--hairline);
  flex: none;
}
.mark {
  width: 20px;
  height: 20px;
  border-radius: 5px;
  background: var(--ink);
  position: relative;
  flex: none;
}
.mark::before {
  content: "";
  position: absolute;
  inset: 5.5px;
  border: 1.8px solid var(--verdigris-light);
  transform: rotate(45deg);
}
.wordmark {
  font-size: 12px;
  font-weight: 600;
  letter-spacing: 0.02em;
  color: var(--ink);
}
.doc-type {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.1em;
  text-transform: uppercase;
  color: var(--slate);
  margin-left: auto;
  padding-right: 4px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 160px;
}
.dismiss {
  flex: none;
  width: 24px;
  height: 24px;
  display: grid;
  place-items: center;
  border: none;
  background: transparent;
  border-radius: 6px;
  color: var(--slate);
  font-size: 15px;
  line-height: 1;
  cursor: pointer;
  padding: 0;
}
.dismiss:hover { background: var(--porcelain); color: var(--ink); }

.body {
  padding: 14px;
  overflow-y: auto;
}

/* Loading state */
.loading-line {
  display: flex;
  align-items: center;
  gap: 10px;
  color: var(--slate);
}
.pulse {
  width: 9px;
  height: 9px;
  flex: none;
  background: var(--verdigris);
  transform: rotate(45deg);
  animation: pulse 1.2s ease-in-out infinite;
}
@keyframes pulse {
  0%, 100% { opacity: 0.35; }
  50% { opacity: 1; }
}
@media (prefers-reduced-motion: reduce) {
  .pulse { animation: none; }
}

/* Verdict + bullets */
.verdict {
  margin: 0 0 12px;
  color: var(--ink-soft);
}
.verdict.benign {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  color: var(--verdigris-deep);
}
.verdict.benign .glyph {
  margin-top: 5px;
}
ul {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
li {
  display: grid;
  grid-template-columns: 14px 1fr;
  gap: 8px;
  padding-top: 10px;
  border-top: 1px solid var(--hairline);
}
.glyph {
  width: 9px;
  height: 9px;
  margin-top: 5px;
  transform: rotate(45deg);
  justify-self: center;
}
.glyph.notable { border: 1.6px solid var(--slate); }
.glyph.concerning { background: var(--madder); }
.glyph.ok { background: var(--verdigris); }
.severity {
  display: block;
  font-size: 9.5px;
  font-weight: 700;
  letter-spacing: 0.12em;
  text-transform: uppercase;
  margin-bottom: 2px;
}
.severity.notable { color: var(--slate); }
.severity.concerning { color: var(--madder); }
.bullet-text { color: var(--ink-soft); }

/* Error state */
.error-msg { color: var(--ink-soft); margin: 0 0 10px; }
.settings-btn {
  font: 600 12px/1 "Segoe UI", system-ui, sans-serif;
  color: #fff;
  background: var(--verdigris);
  border: none;
  border-radius: 6px;
  padding: 8px 14px;
  cursor: pointer;
}
.settings-btn:hover { background: var(--verdigris-deep); }

footer {
  flex: none;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 9px 14px;
  border-top: 1px solid var(--hairline);
  background: var(--porcelain);
  border-radius: 0 0 11px 11px;
  font-size: 10.5px;
  color: var(--slate);
}
.cached-tag {
  flex: none;
  font-size: 9.5px;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  border: 1px solid var(--hairline);
  border-radius: 4px;
  padding: 2px 6px;
  background: #fff;
}
`;

type Placement = "bottom-right" | "bottom-left" | "top-right";

function pickPlacement(anchor: HTMLElement | null): Placement {
  if (!anchor) return "bottom-right";
  const rect = anchor.getBoundingClientRect();
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  // Approximate overlay footprint in each corner; keep clear of the button.
  const overlayW = 404; // width + margin
  const overlayH = 480;
  const inBottomRight = rect.right > vw - overlayW && rect.bottom > vh - overlayH;
  if (!inBottomRight) return "bottom-right";
  const inBottomLeft = rect.left < overlayW && rect.bottom > vh - overlayH;
  if (!inBottomLeft) return "bottom-left";
  return "top-right";
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export class Overlay {
  private host: HTMLElement | null = null;
  private card: HTMLElement | null = null;
  private body: HTMLElement | null = null;
  private docTypeEl: HTMLElement | null = null;
  private footerRight: HTMLElement | null = null;

  wasDismissed(): boolean {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === location.href;
    } catch {
      return false;
    }
  }

  private ensureCard(anchor: HTMLElement | null) {
    if (this.host) return;

    this.host = document.createElement(HOST_TAG);
    const shadow = this.host.attachShadow({ mode: "closed" });

    const style = document.createElement("style");
    style.textContent = OVERLAY_CSS;
    shadow.appendChild(style);

    this.card = el("div", `card ${pickPlacement(anchor)}`);

    const header = el("header");
    header.appendChild(el("div", "mark"));
    header.appendChild(el("span", "wordmark", "unveil.ai"));
    this.docTypeEl = el("span", "doc-type", "");
    header.appendChild(this.docTypeEl);
    const dismiss = el("button", "dismiss", "×");
    dismiss.setAttribute("aria-label", "Dismiss");
    dismiss.addEventListener("click", () => this.dismiss());
    header.appendChild(dismiss);
    this.card.appendChild(header);

    this.body = el("div", "body");
    this.card.appendChild(this.body);

    const footer = el("footer");
    footer.appendChild(el("span", "", "Informational only — not legal advice."));
    this.footerRight = el("span");
    footer.appendChild(this.footerRight);
    this.card.appendChild(footer);

    shadow.appendChild(this.card);
    document.documentElement.appendChild(this.host);

    // Double rAF so the transition runs on first paint.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => this.card?.classList.add("visible")),
    );
  }

  showLoading(anchor: HTMLElement | null) {
    if (this.wasDismissed()) return;
    this.ensureCard(anchor);
    this.setDocType("");
    this.setBody((body) => {
      const line = el("div", "loading-line");
      line.appendChild(el("span", "pulse"));
      line.appendChild(el("span", "", "Reading this document…"));
      body.appendChild(line);
    });
  }

  showResult(result: AnalysisResult, fromCache: boolean, anchor: HTMLElement | null) {
    if (this.wasDismissed()) return;
    this.ensureCard(anchor);
    this.setDocType(result.documentType);
    if (this.footerRight) {
      this.footerRight.textContent = "";
      if (fromCache) this.footerRight.appendChild(el("span", "cached-tag", "cached"));
    }

    this.setBody((body) => {
      if (!result.concerning || result.bullets.length === 0) {
        const verdict = el("p", "verdict benign");
        verdict.appendChild(el("span", "glyph ok"));
        verdict.appendChild(
          el("span", "", result.verdict || "Nothing genuinely concerning found in this document."),
        );
        body.appendChild(verdict);
        return;
      }

      if (result.verdict) body.appendChild(el("p", "verdict", result.verdict));

      const list = el("ul");
      for (const bullet of result.bullets) {
        const item = el("li");
        item.appendChild(el("span", `glyph ${bullet.severity}`));
        const content = el("div");
        content.appendChild(el("span", `severity ${bullet.severity}`, bullet.severity));
        content.appendChild(el("span", "bullet-text", bullet.text));
        item.appendChild(content);
        list.appendChild(item);
      }
      body.appendChild(list);
    });
  }

  showError(error: AnalyzeError, message: string, anchor: HTMLElement | null) {
    if (this.wasDismissed()) return;
    this.ensureCard(anchor);
    this.setDocType("");
    this.setBody((body) => {
      body.appendChild(el("p", "error-msg", message));
      if (error === "no_api_key" || error === "auth_error") {
        const btn = el("button", "settings-btn", "Open unveil.ai settings");
        btn.addEventListener("click", () => {
          void chrome.runtime.sendMessage({ type: "OPEN_OPTIONS" });
        });
        body.appendChild(btn);
      }
    });
  }

  dismiss() {
    try {
      sessionStorage.setItem(DISMISS_KEY, location.href);
    } catch {
      /* sessionStorage unavailable (sandboxed frame) — dismiss non-persistently */
    }
    const host = this.host;
    const card = this.card;
    this.host = null;
    this.card = null;
    this.body = null;
    if (!host || !card) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) {
      host.remove();
      return;
    }
    card.classList.remove("visible");
    card.classList.add("leaving");
    // transitionend can be swallowed if the tab is backgrounded — keep a fallback.
    const remove = () => host.remove();
    card.addEventListener("transitionend", remove, { once: true });
    window.setTimeout(remove, 400);
  }

  private setDocType(label: string) {
    if (this.docTypeEl) this.docTypeEl.textContent = label;
  }

  private setBody(build: (body: HTMLElement) => void) {
    if (!this.body) return;
    this.body.textContent = "";
    build(this.body);
  }
}
