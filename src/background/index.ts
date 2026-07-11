/**
 * unveil.ai background service worker — message router.
 *
 * Holds the only code path that talks to the Claude API. The content script
 * and popup send requests here; the API key never enters page context.
 */
import { analyzeDocument } from "./analyze";
import { getApiKey } from "../shared/storage";
import type { AnalyzeResponse, BackgroundRequest } from "../shared/types";

async function handleAnalyze(
  request: Extract<BackgroundRequest, { type: "ANALYZE" }>,
): Promise<AnalyzeResponse> {
  const apiKey = await getApiKey();
  if (!apiKey) {
    return {
      ok: false,
      error: "no_api_key",
      message: "Add your Anthropic API key in unveil.ai settings to enable analysis.",
    };
  }
  return analyzeDocument(apiKey, request.url, request.title, request.text);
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
        sendResponse(null); // caching lands with the cache module
        return false;
      default:
        return false;
    }
  },
);
