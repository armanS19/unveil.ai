/**
 * unveil.ai toolbar popup — status panel and manual analysis trigger.
 *
 * Talks to the content script of the active tab (page state, trigger) and
 * to the background worker (API key presence, options page).
 */
import "./popup.css";
import type { AnalysisResult, ContentRequest, PageState } from "../shared/types";

const body = document.getElementById("body") as HTMLElement;
const docTypeEl = document.getElementById("doc-type") as HTMLElement;
const footerRight = document.getElementById("footer-right") as HTMLElement;

document.getElementById("settings")?.addEventListener("click", () => {
  void chrome.runtime.sendMessage({ type: "OPEN_OPTIONS" });
});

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

function clear() {
  body.textContent = "";
  docTypeEl.textContent = "";
  footerRight.textContent = "";
}

async function activeTabId(): Promise<number | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab?.id ?? null;
}

async function sendToTab<T>(tabId: number, message: ContentRequest): Promise<T | null> {
  try {
    return (await chrome.tabs.sendMessage(tabId, message)) as T;
  } catch {
    return null; // no content script on this page (chrome://, web store, …)
  }
}

function renderUnavailable() {
  clear();
  body.appendChild(el("p", "muted", "unveil.ai can’t run on this page."));
}

function renderNoKey() {
  clear();
  body.appendChild(
    el("p", "muted", "Add your Google Gemini API key to enable analysis."),
  );
  const actions = el("div", "actions");
  const btn = el("button", "primary", "Open settings");
  btn.addEventListener("click", () => {
    void chrome.runtime.sendMessage({ type: "OPEN_OPTIONS" });
  });
  actions.appendChild(btn);
  body.appendChild(actions);
}

function renderLoading() {
  clear();
  const line = el("div", "loading-line");
  line.appendChild(el("span", "pulse"));
  line.appendChild(el("span", "", "Reading this document…"));
  body.appendChild(line);
}

function renderResult(result: AnalysisResult, fromCache: boolean, tabId: number) {
  clear();
  docTypeEl.textContent = result.documentType;
  if (fromCache) footerRight.appendChild(el("span", "cached-tag", "cached"));

  if (!result.concerning || result.bullets.length === 0) {
    const verdict = el("p", "verdict benign");
    verdict.appendChild(el("span", "glyph ok"));
    verdict.appendChild(
      el("span", "", result.verdict || "Nothing genuinely concerning found in this document."),
    );
    body.appendChild(verdict);
  } else {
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
  }

  const actions = el("div", "actions");
  const reanalyze = el("button", "ghost", "Re-analyze");
  reanalyze.addEventListener("click", () => void triggerAnalysis(tabId, true));
  actions.appendChild(reanalyze);
  body.appendChild(actions);
}

function renderError(message: string, needsKey: boolean) {
  clear();
  body.appendChild(el("p", "error-msg", message));
  if (needsKey) {
    const actions = el("div", "actions");
    const btn = el("button", "primary", "Open settings");
    btn.addEventListener("click", () => {
      void chrome.runtime.sendMessage({ type: "OPEN_OPTIONS" });
    });
    actions.appendChild(btn);
    body.appendChild(actions);
  }
}

function renderNotDetected(tabId: number) {
  clear();
  body.appendChild(
    el(
      "p",
      "muted",
      "This page doesn’t look like a terms-of-service or privacy-policy document.",
    ),
  );
  const actions = el("div", "actions");
  const btn = el("button", "primary", "Analyze anyway");
  btn.addEventListener("click", () => void triggerAnalysis(tabId, false));
  actions.appendChild(btn);
  body.appendChild(actions);
}

async function triggerAnalysis(tabId: number, force: boolean) {
  renderLoading();
  await sendToTab(tabId, { type: "ANALYZE_PAGE", force });
  await pollUntilSettled(tabId);
}

async function pollUntilSettled(tabId: number) {
  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, 700));
    const state = await sendToTab<PageState>(tabId, { type: "GET_PAGE_STATE" });
    if (!state) return renderUnavailable();
    if (state.status === "done" && state.result) {
      return renderResult(state.result, state.fromCache ?? false, tabId);
    }
    if (state.status === "error" && state.error) {
      return renderError(
        state.error.message,
        state.error.error === "no_api_key" || state.error.error === "auth_error",
      );
    }
  }
  renderError("Analysis is taking unusually long. Try again.", false);
}

async function init() {
  const tabId = await activeTabId();
  if (tabId === null) return renderUnavailable();

  const state = await sendToTab<PageState>(tabId, { type: "GET_PAGE_STATE" });
  if (!state) return renderUnavailable();

  const hasKey = (await chrome.runtime.sendMessage({ type: "HAS_API_KEY" })) as boolean;
  if (!hasKey && state.status !== "done") return renderNoKey();

  switch (state.status) {
    case "done":
      if (state.result) return renderResult(state.result, state.fromCache ?? false, tabId);
      break;
    case "loading":
      renderLoading();
      return pollUntilSettled(tabId);
    case "error":
      if (state.error) {
        return renderError(
          state.error.message,
          state.error.error === "no_api_key" || state.error.error === "auth_error",
        );
      }
      break;
    case "idle":
      break;
  }
  renderNotDetected(tabId);
}

void init();
