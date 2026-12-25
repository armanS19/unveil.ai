/**
 * Toolbar popup: shows what the content script knows about the current tab,
 * and lets the user start a review by hand.
 */
import "./popup.css";
import { brand, button, el, iconButton } from "../shared/dom";
import type { BackgroundRequest, ContentRequest, ExtensionStatus, PageState } from "../shared/types";
import { errorView, loadingView, messageView, resultView, type DoneState } from "../shared/views";

const POLL_MS = 500;
/** Longer than the background worker can take, retries included. */
const GIVE_UP_MS = 120_000;

const view = document.getElementById("view")!;
const footer = document.getElementById("footer")!;

const openSettings = () => void chrome.runtime.openOptionsPage();
document
  .getElementById("header")!
  .append(brand(), iconButton("settings", "Settings", openSettings));

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** @returns null when no content script is running in the tab */
async function askPage<T>(tabId: number, message: ContentRequest): Promise<T | null> {
  try {
    return await chrome.tabs.sendMessage<ContentRequest, T>(tabId, message);
  } catch {
    return null;
  }
}

function pageLine(page: PageState): HTMLElement {
  const supported = page.signals.detected || (page.analysis.status === "done" && page.analysis.result.isLegalDocument);
  const kind =
    page.analysis.status === "done" && supported
      ? page.analysis.result.documentType
      : supported
        ? "Legal document"
        : "Not a legal document";
  const label = kind.charAt(0).toUpperCase() + kind.slice(1);
  return el(
    "div",
    "page",
    el("span", "host", page.host),
    el("span", supported ? "kind supported" : "kind", label),
  );
}

function show(content: HTMLElement, page?: PageState, footerAction?: HTMLElement, footerText?: string) {
  view.replaceChildren(...(page ? [pageLine(page)] : []), content);
  view.scrollTop = 0;
  footer.replaceChildren(el("span", "", footerText ?? "For information only. Not legal advice."));
  if (footerAction) footer.append(footerAction);
}

function savedLabel({ fromCache, analyzedAt }: DoneState): string | undefined {
  if (!fromCache) return undefined;
  const date = new Date(analyzedAt).toLocaleDateString("en", { month: "short", day: "numeric" });
  return `Saved result from ${date}. Not legal advice.`;
}

function render(tabId: number, page: PageState, status: ExtensionStatus): void {
  const { analysis } = page;
  const review = (force: boolean) => () => void startReview(tabId, force, status);

  switch (analysis.status) {
    case "loading":
      return show(loadingView(analysis.wordCount), page);

    case "done":
      return show(
        resultView(analysis, (quote) => void showClause(tabId, quote)),
        page,
        button("Review again", "link-button", review(true)),
        savedLabel(analysis),
      );

    case "error":
      // The key may have been added since this page failed for lack of one.
      if (analysis.error !== "no_api_key" || !status.hasKey) {
        return show(
          errorView(analysis, {
            retry: review(false),
            settings: openSettings,
            reload: () => void reloadTab(tabId),
          }),
          page,
        );
      }
  }

  if (!status.hasKey) {
    return show(errorView({ status: "error", error: "no_api_key" }, { settings: openSettings, retry: openSettings, reload: openSettings }), page);
  }
  if (page.signals.detected) {
    return show(
      messageView(
        "Ready to review",
        "Check this document for clauses that affect your rights, money or privacy. Its text will be sent to Google Gemini.",
        button("Review this page", "button primary", review(false)),
      ),
      page,
    );
  }
  show(
    messageView(
      "No legal document found here",
      "Open a site’s terms or privacy policy and the review starts there. If this page is one, review it anyway. Its text will be sent to Google Gemini.",
      button("Review anyway", "button", review(false)),
    ),
    page,
  );
}

function showUnavailable(tabId: number | undefined): void {
  const actions =
    tabId === undefined
      ? []
      : [button("Reload page", "button", () => void reloadTab(tabId))];
  show(
    messageView(
      "Can’t read this page",
      "Chrome keeps extensions out of its own pages, the Web Store and PDFs. If this is an ordinary site that was open before you installed unveil.ai, reload it.",
      ...actions,
    ),
  );
}

async function reloadTab(tabId: number): Promise<void> {
  await chrome.tabs.reload(tabId);
  window.close();
}

async function showClause(tabId: number, quote: string): Promise<void> {
  if (await askPage<boolean>(tabId, { type: "SHOW_CLAUSE", quote })) {
    window.close(); // get out of the way of the highlighted text
    return;
  }
  view.querySelector(".clause-missing")?.remove();
  view.prepend(
    el("p", "note clause-missing", "That clause isn’t visible right now. It may be in a collapsed section of the page."),
  );
  view.scrollTop = 0;
}

async function startReview(tabId: number, force: boolean, status: ExtensionStatus): Promise<void> {
  await askPage(tabId, { type: "ANALYZE_PAGE", force });
  await follow(tabId, status);
}

/** Show the page's state, and keep it current while a review is running. */
async function follow(tabId: number, status: ExtensionStatus): Promise<void> {
  const deadline = Date.now() + GIVE_UP_MS;
  let shown = "";
  while (Date.now() < deadline) {
    const page = await askPage<PageState>(tabId, { type: "GET_PAGE_STATE" });
    if (!page) return showUnavailable(tabId);
    // Redrawing an unchanged view would restart its animations.
    const next = JSON.stringify(page);
    if (next !== shown) render(tabId, page, status);
    shown = next;
    if (page.analysis.status !== "loading") return;
    await sleep(POLL_MS);
  }
  show(
    errorView(
      { status: "error", error: "timeout" },
      { retry: () => location.reload(), settings: openSettings, reload: () => void reloadTab(tabId) },
    ),
  );
}

async function init(): Promise<void> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.id === undefined) return showUnavailable(undefined);
  const request: BackgroundRequest = { type: "GET_STATUS" };
  const status = await chrome.runtime.sendMessage<BackgroundRequest, ExtensionStatus | undefined>(request);
  await follow(tab.id, status ?? { hasKey: false, autoAnalyze: true });
}

void init();
