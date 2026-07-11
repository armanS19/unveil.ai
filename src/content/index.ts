/**
 * unveil.ai content script.
 *
 * Runs at document_idle on every page:
 *  1. Detect whether this looks like a ToS / privacy-policy page
 *     (re-checking briefly after load for late-appearing consent modals).
 *  2. If detected, extract the document text and ask the background worker
 *     to analyze it, then render the result in the inline overlay.
 *  3. Answer state/trigger requests from the toolbar popup.
 */
import { detectLegalPage } from "./detect";
import { extractDocumentText } from "./extract";
import { Overlay } from "./overlay";
import type {
  AnalyzeResponse,
  BackgroundRequest,
  ContentRequest,
  DetectionSignals,
  PageState,
} from "../shared/types";

const overlay = new Overlay();

const state: PageState = {
  signals: {
    urlMatch: false,
    agreeButton: false,
    textShape: "none",
    score: 0,
    detected: false,
  },
  status: "idle",
};

let agreeButtonEl: HTMLElement | null = null;
let analysisStarted = false;

async function analyzePage(options?: { force?: boolean; showOverlay?: boolean }) {
  const force = options?.force ?? false;
  const show = options?.showOverlay ?? true;
  if (analysisStarted && !force) return;
  analysisStarted = true;

  state.status = "loading";
  if (show) overlay.showLoading(agreeButtonEl);

  const doc = extractDocumentText();
  const request: BackgroundRequest = {
    type: "ANALYZE",
    url: location.href,
    title: document.title,
    text: doc.text,
    truncated: doc.truncated,
    force,
  };

  let response: AnalyzeResponse;
  try {
    response = (await chrome.runtime.sendMessage(request)) as AnalyzeResponse;
  } catch (err) {
    response = {
      ok: false,
      error: "api_error",
      message: err instanceof Error ? err.message : String(err),
    };
  }

  if (response.ok) {
    state.status = "done";
    state.result = response.result;
    state.fromCache = response.fromCache;
    state.error = undefined;
    if (show) overlay.showResult(response.result, response.fromCache, agreeButtonEl);
  } else {
    state.status = "error";
    state.error = { error: response.error, message: response.message };
    if (show) overlay.showError(response.error, response.message, agreeButtonEl);
  }
}

function runDetection(reason: string): DetectionSignals {
  const { agreeButtonEl: button, ...signals } = detectLegalPage();
  agreeButtonEl = button;
  state.signals = signals;
  console.debug(`[unveil.ai] detection (${reason})`, signals);
  if (signals.detected) void analyzePage();
  return signals;
}

/** Popup asks for page state or triggers a manual analysis. */
chrome.runtime.onMessage.addListener(
  (message: ContentRequest, _sender, sendResponse) => {
    switch (message.type) {
      case "GET_PAGE_STATE":
        sendResponse(state);
        return false;
      case "ANALYZE_PAGE":
        // Manual trigger: analyze even if heuristics didn't fire.
        void analyzePage({ force: message.force ?? false });
        sendResponse(true);
        return false;
      default:
        return false;
    }
  },
);

function main() {
  if (runDetection("initial").detected) return;

  // Consent modals often render after page load — watch for DOM additions
  // for a short window and re-check, debounced.
  let debounce: number | undefined;
  const observer = new MutationObserver((mutations) => {
    const addedNodes = mutations.reduce((n, m) => n + m.addedNodes.length, 0);
    if (addedNodes === 0) return;
    clearTimeout(debounce);
    debounce = window.setTimeout(() => {
      if (runDetection("mutation").detected) observer.disconnect();
    }, 600);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  window.setTimeout(() => observer.disconnect(), 15_000);
}

main();
