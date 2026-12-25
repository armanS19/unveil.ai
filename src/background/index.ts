/**
 * unveil.ai service worker: routes messages and owns all Gemini traffic.
 *
 * Content scripts live inside web pages, so they never see the API key. They
 * send document text here and get a finished result (or an error code) back.
 */
import { getApiKey, getSettings } from "../shared/storage";
import type { AnalyzeResponse, BackgroundRequest, ExtensionStatus } from "../shared/types";
import { analyzeDocument, checkKey } from "./analyze";
import { getCachedAnalysis, pruneCache, setCachedAnalysis } from "./cache";

const MIN_TEXT_CHARS = 200;

// By default content scripts can read storage.local, where the key is kept.
// Limit it to the extension's own pages.
void chrome.storage.local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });

async function handleAnalyze(
  request: Extract<BackgroundRequest, { type: "ANALYZE" }>,
): Promise<AnalyzeResponse> {
  if (request.text.trim().length < MIN_TEXT_CHARS) return { ok: false, error: "too_little_text" };

  if (!request.force) {
    const cached = await getCachedAnalysis(request.text);
    if (cached) return { ok: true, fromCache: true, ...cached };
  }

  const apiKey = await getApiKey();
  if (!apiKey) return { ok: false, error: "no_api_key" };

  const response = await analyzeDocument(apiKey, request);
  if (response.ok) {
    try {
      await setCachedAnalysis(request.text, response.result, response.analyzedAt);
    } catch (err) {
      // A full disk shouldn't cost the user a result they already have.
      console.warn("[unveil.ai] couldn't save the result", err);
    }
  }
  return response;
}

async function getStatus(): Promise<ExtensionStatus> {
  const [settings, key] = await Promise.all([getSettings(), getApiKey()]);
  return { ...settings, hasKey: key !== null };
}

function handle(message: BackgroundRequest): Promise<unknown> | undefined {
  switch (message.type) {
    case "ANALYZE":
      return handleAnalyze(message).catch((err: unknown): AnalyzeResponse => {
        console.error("[unveil.ai] analysis failed", err);
        return { ok: false, error: "unknown" };
      });
    case "GET_STATUS":
      return getStatus();
    case "CHECK_KEY":
      return checkKey(message.key);
    case "OPEN_OPTIONS":
      return chrome.runtime.openOptionsPage();
    default:
      return undefined;
  }
}

chrome.runtime.onMessage.addListener((message: BackgroundRequest, _sender, sendResponse) => {
  const reply = handle(message);
  if (!reply) return false;
  // Always answer. A handler that rejects without replying leaves the sender
  // waiting on a loading screen.
  reply.then(sendResponse, (err: unknown) => {
    console.error("[unveil.ai]", message.type, err);
    sendResponse(undefined);
  });
  return true; // keep the channel open for the async reply
});

chrome.runtime.onInstalled.addListener(({ reason }) => {
  void pruneCache();
  if (reason === chrome.runtime.OnInstalledReason.INSTALL) void chrome.runtime.openOptionsPage();
});
chrome.runtime.onStartup.addListener(() => void pruneCache());
