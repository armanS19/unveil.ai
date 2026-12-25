/**
 * unveil.ai content script — runs on every page once it has loaded.
 *
 *  1. Watch the page until it looks like a legal document (or time runs out).
 *  2. Extract the text, ask the background worker to analyze it, and show the
 *     result in the overlay.
 *  3. Answer the toolbar popup's questions about this page.
 */
import { countWords } from "../shared/text";
import type {
  AnalysisState,
  AnalyzeResponse,
  BackgroundRequest,
  ContentRequest,
  DetectionSignals,
  ExtensionStatus,
  PageState,
} from "../shared/types";
import { detectLegalPage, findAgreeButton, mightBeLegalPage } from "./detect";
import { extractDocumentText, type ExtractedDocument } from "./extract";
import { clearClause, showClause } from "./locate";
import { Overlay } from "./overlay";

/** Documents and consent dialogs often render after load; look for this long. */
const WATCH_MS = 15_000;
const RECHECK_MS = 800;
/** Before reading, wait for text to stop changing — but not forever. */
const SETTLE_INTERVAL_MS = 300;
const SETTLE_MAX_MS = 3_000;

const NO_SIGNALS: DetectionSignals = {
  urlMatch: false,
  titleMatch: false,
  agreeButton: false,
  textShape: "none",
  score: 0,
  detected: false,
};

let signals = NO_SIGNALS;
let analysis: AnalysisState = { status: "idle" };
let stopWatching = () => {};
/** Text of the document the current analysis is about. */
let reviewedText = "";
/** Goes up on every new page or analysis, so answers to old requests are dropped. */
let currentRun = 0;

const overlay = new Overlay({
  onRetry: () => void analyzePage(false),
  onAnalyze: () => void analyzePage(false),
  onOpenSettings: () => void ask({ type: "OPEN_OPTIONS" }),
  onReload: () => location.reload(),
  onShowClause: showClause,
  onClose: clearClause,
});

function ask<T>(request: BackgroundRequest): Promise<T | undefined> {
  return chrome.runtime.sendMessage<BackgroundRequest, T | undefined>(request);
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function extractWhenSettled(): Promise<ExtractedDocument> {
  let doc = extractDocumentText();
  reviewedText = doc.text;
  for (let waited = 0; waited < SETTLE_MAX_MS; waited += SETTLE_INTERVAL_MS) {
    await sleep(SETTLE_INTERVAL_MS);
    const next = extractDocumentText();
    if (next.text === doc.text) break;
    doc = next;
    reviewedText = doc.text;
  }
  return doc;
}

async function requestAnalysis(doc: ExtractedDocument, force: boolean): Promise<AnalysisState> {
  let response: AnalyzeResponse | undefined;
  try {
    response = await ask<AnalyzeResponse>({
      type: "ANALYZE",
      url: location.href,
      title: document.title,
      text: doc.text,
      truncated: doc.truncated,
      force,
    });
  } catch {
    // After an update, this copy of the script is cut off from the extension
    // and chrome.runtime.id disappears.
    return { status: "error", error: chrome.runtime?.id ? "unknown" : "extension_reloaded" };
  }
  if (!response) return { status: "error", error: "unknown" };
  if (!response.ok) return { status: "error", error: response.error, detail: response.detail };
  return {
    status: "done",
    result: response.result,
    fromCache: response.fromCache,
    analyzedAt: response.analyzedAt,
    truncated: doc.truncated,
  };
}

/** @param requested true when the user asked, false when detection did */
async function analyzePage(force: boolean, requested = true): Promise<void> {
  if (analysis.status === "loading") return; // one request at a time
  stopWatching();
  const run = ++currentRun;
  if (requested) overlay.reopen();

  const update = (next: AnalysisState) => {
    analysis = next;
    overlay.render(next, findAgreeButton());
  };

  try {
    update({ status: "loading", wordCount: 0 });
    const doc = await extractWhenSettled();
    if (run !== currentRun) return;

    update({ status: "loading", wordCount: countWords(doc.text) });
    const outcome = await requestAnalysis(doc, force);
    if (run !== currentRun) return; // the user has moved on to another page
    update(outcome);
  } catch (err) {
    console.error("[unveil.ai] review failed", err);
    if (run === currentRun) update({ status: "error", error: "unknown" });
  }
}

function checkPage(): boolean {
  const looksLegal = mightBeLegalPage(document.body.textContent ?? "");
  const text = looksLegal ? extractDocumentText().text : "";
  signals = detectLegalPage(text, looksLegal ? findAgreeButton() : null);
  return signals.detected;
}

async function onDetected(): Promise<void> {
  const run = currentRun;
  let status: ExtensionStatus | undefined;
  try {
    status = await ask<ExtensionStatus>({ type: "GET_STATUS" });
  } catch {
    return; // extension was reloaded; nothing useful to offer here
  }
  if (run !== currentRun || analysis.status !== "idle") return;
  if (status?.autoAnalyze) {
    void analyzePage(false, false);
  } else {
    overlay.offer(findAgreeButton());
  }
}

/** Check now, then again whenever content is added, until found or timed out. */
function watchPage(): void {
  stopWatching();
  if (checkPage()) return void onDetected();

  let pending: number | undefined;
  // Throttled rather than debounced: a page that never stops changing (a
  // ticker, a video player) would push a debounced check back forever.
  const observer = new MutationObserver(() => {
    pending ??= window.setTimeout(() => {
      pending = undefined;
      if (!checkPage()) return;
      stopWatching();
      void onDetected();
    }, RECHECK_MS);
  });
  const timeout = window.setTimeout(() => stopWatching(), WATCH_MS);
  stopWatching = () => {
    observer.disconnect();
    clearTimeout(timeout);
    clearTimeout(pending);
    stopWatching = () => {};
  };
  observer.observe(document.body, { childList: true, subtree: true });
}

/** The address without in-page anchors, but keeping "#/terms" style routes. */
function documentAddress(): string {
  const { origin, pathname, search, hash } = location;
  return origin + pathname + search + (/^#!?\//.test(hash) ? hash : "");
}

/** Forget the last document and look for a new one. */
function startOver(): void {
  currentRun++;
  signals = NO_SIGNALS;
  analysis = { status: "idle" };
  overlay.remove();
  watchPage();
}

/**
 * Single-page apps change documents without reloading this script. They change
 * the address first and the content some time later, so the address alone says
 * nothing: start over only once the reviewed text has gone. If it never goes
 * (say, "?tab=2" on the same page), the result still applies and stays.
 */
function watchNavigation(): void {
  let address = documentAddress();
  let waiting: number | undefined;
  // The Navigation API is newer than TypeScript's DOM types.
  const { navigation } = window as { navigation?: EventTarget };
  navigation?.addEventListener("currententrychange", () => {
    if (documentAddress() === address) return;
    address = documentAddress();
    clearInterval(waiting);
    if (analysis.status === "idle") return startOver();

    const giveUpAt = Date.now() + WATCH_MS;
    waiting = window.setInterval(() => {
      const replaced = extractDocumentText().text !== reviewedText;
      if (replaced || Date.now() > giveUpAt) clearInterval(waiting);
      if (replaced) startOver();
    }, SETTLE_INTERVAL_MS);
  });
}

chrome.runtime.onMessage.addListener((message: ContentRequest, _sender, sendResponse) => {
  switch (message.type) {
    case "GET_PAGE_STATE":
      sendResponse({ host: location.host, signals, analysis } satisfies PageState);
      break;
    case "ANALYZE_PAGE":
      void analyzePage(message.force);
      sendResponse(true);
      break;
    case "SHOW_CLAUSE":
      sendResponse(showClause(message.quote));
      break;
  }
  return false;
});

// XML and SVG pages have no body to watch.
if (document.body) {
  watchNavigation();
  watchPage();
}
