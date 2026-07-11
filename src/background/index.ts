/**
 * unveil.ai background service worker — message router.
 *
 * Holds the only code path that talks to the Gemini API. The content script
 * and popup send requests here; the API key never enters page context.
 * Results are cached per URL for 30 days.
 */
import { analyzeDocument } from "./analyze";
import { getCachedAnalysis, setCachedAnalysis, pruneExpired } from "./cache";
import { getApiKey } from "../shared/storage";
import type { AnalyzeResponse, BackgroundRequest } from "../shared/types";

async function handleAnalyze(
  request: Extract<BackgroundRequest, { type: "ANALYZE" }>,
): Promise<AnalyzeResponse> {
  if (!request.force) {
    const cached = await getCachedAnalysis(request.url);
    if (cached) {
      return {
        ok: true,
        result: cached.result,
        fromCache: true,
        analyzedAt: cached.analyzedAt,
      };
    }
  }

  if (request.text.trim().length < 200) {
    return {
      ok: false,
      error: "api_error",
      message: "There isn’t enough readable text on this page to analyze.",
    };
  }

  const apiKey = await getApiKey();
  if (!apiKey) {
    return {
      ok: false,
      error: "no_api_key",
      message: "Add your Google Gemini API key in unveil.ai settings to enable analysis.",
    };
  }

  const response = await analyzeDocument(
    apiKey,
    request.url,
    request.title,
    request.text,
    request.truncated ?? false,
  );
  if (response.ok) {
    await setCachedAnalysis(request.url, response.result, response.analyzedAt);
  }
  return response;
}

chrome.runtime.onMessage.addListener(
  (message: BackgroundRequest, _sender, sendResponse) => {
    switch (message.type) {
      case "ANALYZE":
        handleAnalyze(message).then(sendResponse);
        return true; // async response
      case "HAS_API_KEY":
        getApiKey().then((key) => sendResponse(key !== null));
        return true;
      case "GET_CACHED":
        getCachedAnalysis(message.url).then(sendResponse);
        return true;
      case "OPEN_OPTIONS":
        chrome.runtime.openOptionsPage();
        sendResponse(true);
        return false;
      default:
        return false;
    }
  },
);

chrome.runtime.onInstalled.addListener(() => {
  void pruneExpired();
});
