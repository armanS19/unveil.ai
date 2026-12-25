/**
 * The inline overlay: a small panel in a corner of the page, clear of the
 * "I agree" button. It informs; it never blocks or intercepts a click.
 *
 * It lives in a closed shadow root so the page's styles can't reach in, the
 * overlay's can't leak out, and page scripts can't read the result.
 */
import themeCss from "../shared/theme.css?inline";
import { brand, button, el, iconButton } from "../shared/dom";
import { describeError } from "../shared/errors";
import type { AnalysisState } from "../shared/types";
import { errorView, headline, loadingView, messageView, resultView, riskLevel } from "../shared/views";
import overlayCss from "./overlay.css?inline";

const DISMISS_KEY = "unveil-ai-dismissed";

interface OverlayHandlers {
  onRetry: () => void;
  onAnalyze: () => void;
  onOpenSettings: () => void;
  onReload: () => void;
  /** @returns whether the clause could be shown */
  onShowClause: (quote: string) => boolean;
  onClose: () => void;
}

type Corner = "bottom-right" | "bottom-left" | "top-right";

/** The first corner where the panel wouldn't cover the agree button. */
export function pickCorner(
  anchor: { left: number; right: number; bottom: number } | null,
  viewport: { width: number; height: number },
): Corner {
  const panelWidth = 392; // including margins
  const panelHeight = 552;
  if (!anchor || anchor.bottom < viewport.height - panelHeight) return "bottom-right";
  if (anchor.right <= viewport.width - panelWidth) return "bottom-right";
  if (anchor.left >= panelWidth) return "bottom-left";
  return "top-right";
}

export class Overlay {
  private host: HTMLElement | null = null;
  private root: ShadowRoot | null = null;
  private corner: Corner = "bottom-right";
  private minimized = false;
  private view: { content: HTMLElement; label: string; mark: string } | null = null;

  constructor(private readonly handlers: OverlayHandlers) {}

  /** The user asked for an analysis, which overrides an earlier dismissal. */
  reopen(): void {
    this.minimized = false;
    try {
      sessionStorage.removeItem(DISMISS_KEY);
    } catch {
      /* storage is blocked on this page */
    }
  }

  render(state: AnalysisState, anchor: HTMLElement | null): void {
    switch (state.status) {
      case "idle":
        return this.remove();
      case "loading":
        return this.show(anchor, loadingView(state.wordCount), "Reading the document", "notable");
      case "done":
        return this.show(
          anchor,
          resultView(state, (quote) => this.showClause(quote)),
          headline(state),
          riskLevel(state),
        );
      case "error":
        return this.show(
          anchor,
          errorView(state, {
            retry: this.handlers.onRetry,
            settings: this.handlers.onOpenSettings,
            reload: this.handlers.onReload,
          }),
          describeError(state.error).title,
          "notable",
        );
    }
  }

  /** Shown instead of analyzing when automatic review is turned off. */
  offer(anchor: HTMLElement | null): void {
    const content = messageView(
      "This looks like a legal document",
      "Review it for clauses that affect your rights, money or privacy. Its text will be sent to Google Gemini.",
      button("Review this page", "button primary", this.handlers.onAnalyze),
    );
    this.show(anchor, content, "Review this page", "notable");
  }

  remove(): void {
    this.host?.remove();
    this.host = null;
    this.root = null;
    this.view = null;
    this.minimized = false;
    this.handlers.onClose();
  }

  private isDismissed(): boolean {
    try {
      return sessionStorage.getItem(DISMISS_KEY) === location.href;
    } catch {
      return false;
    }
  }

  private dismiss(): void {
    try {
      sessionStorage.setItem(DISMISS_KEY, location.href);
    } catch {
      /* storage is blocked on this page, so the dismissal lasts until reload */
    }
    this.remove();
  }

  private show(anchor: HTMLElement | null, content: HTMLElement, label: string, mark: string): void {
    if (this.isDismissed()) return;
    if (!this.root) {
      this.corner = pickCorner(anchor?.getBoundingClientRect() ?? null, {
        width: window.innerWidth,
        height: window.innerHeight,
      });
      this.host = document.createElement("unveil-ai-overlay");
      this.root = this.host.attachShadow({ mode: "closed" });
      const style = document.createElement("style");
      style.textContent = themeCss + overlayCss;
      this.root.append(style);
      document.documentElement.append(this.host);
    }
    this.view = { content, label, mark };
    this.draw();
  }

  private draw(focusSelector?: string): void {
    if (!this.root || !this.view) return;
    const existing = this.root.querySelector(".panel");
    if (existing && !this.minimized) {
      // Swap only the content, so the panel doesn't replay its entrance.
      existing.querySelector(".content")!.replaceChildren(this.view.content);
      return;
    }
    this.root.querySelector(".panel, .pill")?.remove();
    this.root.append(this.minimized ? this.pill(this.view) : this.panel(this.view.content));
    if (focusSelector) this.root.querySelector<HTMLElement>(focusSelector)?.focus();
  }

  private panel(content: HTMLElement): HTMLElement {
    // Not <main>: the page has its own, and there should be only one.
    const main = el("div", "content", content);
    main.setAttribute("aria-live", "polite");
    const panel = el(
      "aside",
      `panel ${this.corner}`,
      el(
        "header",
        "",
        brand(),
        iconButton("minimize", "Minimize", () => this.setMinimized(true)),
        iconButton("close", "Close", () => this.dismiss()),
      ),
      main,
      el("footer", "", "For information only. Not legal advice."),
    );
    panel.setAttribute("aria-label", "unveil.ai document review");
    panel.addEventListener("keydown", (event) => {
      if (event.key === "Escape") this.setMinimized(true);
      // Keep the page's single-key shortcuts from firing while using the panel.
      event.stopPropagation();
    });
    return panel;
  }

  private pill({ label, mark }: { label: string; mark: string }): HTMLElement {
    const pill = button("", `pill ${this.corner}`, () => this.setMinimized(false));
    pill.append(el("span", `mark ${mark}`), label);
    pill.setAttribute("aria-label", `unveil.ai: ${label}. Open review.`);
    return pill;
  }

  private setMinimized(minimized: boolean): void {
    this.minimized = minimized;
    this.draw(minimized ? ".pill" : ".icon-button");
  }

  private showClause(quote: string): void {
    if (this.handlers.onShowClause(quote)) return;
    const main = this.root?.querySelector(".content");
    main?.querySelector(".clause-missing")?.remove();
    main?.prepend(
      el("p", "note clause-missing", "That clause isn’t visible right now. It may be in a collapsed section of the page."),
    );
    main?.scrollTo({ top: 0 });
  }
}
