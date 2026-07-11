/**
 * unveil.ai content script.
 *
 * Runs at document_idle on every page:
 *  1. Detect whether this looks like a ToS / privacy-policy page.
 *  2. Re-check briefly after load for late-appearing consent modals.
 */
import { detectLegalPage } from "./detect";
import { extractDocumentText } from "./extract";
import type { AnalyzeResponse, BackgroundRequest } from "../shared/types";

let analysisStarted = false;

async function analyzePage() {
  if (analysisStarted) return;
  analysisStarted = true;

  const doc = extractDocumentText();
  console.log(
    `[unveil.ai] extracted ${doc.text.length} chars` +
      (doc.truncated ? ` (truncated from ${doc.sourceLength})` : ""),
  );

  const request: BackgroundRequest = {
    type: "ANALYZE",
    url: location.href,
    title: document.title,
    text: doc.text,
  };
  const response = (await chrome.runtime.sendMessage(request)) as AnalyzeResponse;
  console.log("[unveil.ai] analysis", response);
}

function runDetection(reason: string): boolean {
  const signals = detectLegalPage();
  console.log(`[unveil.ai] detection (${reason})`, {
    url: location.href,
    urlMatch: signals.urlMatch,
    agreeButton: signals.agreeButton,
    textShape: signals.textShape,
    score: signals.score,
    detected: signals.detected,
  });
  if (signals.detected) void analyzePage();
  return signals.detected;
}

function main() {
  if (runDetection("initial")) return;

  // Consent modals often render after page load — watch for large DOM
  // additions for a short window and re-check, debounced.
  let debounce: number | undefined;
  const observer = new MutationObserver((mutations) => {
    const addedNodes = mutations.reduce((n, m) => n + m.addedNodes.length, 0);
    if (addedNodes === 0) return;
    clearTimeout(debounce);
    debounce = window.setTimeout(() => {
      if (runDetection("mutation")) observer.disconnect();
    }, 600);
  });
  observer.observe(document.body, { childList: true, subtree: true });
  window.setTimeout(() => observer.disconnect(), 15_000);
}

main();
