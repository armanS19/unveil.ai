/**
 * Every way an analysis can fail, with the words shown for it.
 *
 * The background worker reports a code; the popup and the overlay both look
 * the copy up here, so the same failure always reads the same way.
 */
export type ErrorAction = "settings" | "retry" | "reload";

interface ErrorCopy {
  title: string;
  message: string;
  actions: ErrorAction[];
}

export const ERRORS = {
  no_api_key: {
    title: "Add your Gemini API key",
    message: "unveil.ai reviews documents with your own free key from Google.",
    actions: ["settings"],
  },
  auth_error: {
    title: "Google rejected the API key",
    message: "Check the key in settings. A key made in the last minute may not be active yet.",
    actions: ["settings", "retry"],
  },
  rate_limited: {
    title: "Too many requests",
    message: "Your key reached its short-term limit. Wait a minute, then try again.",
    actions: ["retry"],
  },
  quota_exhausted: {
    title: "Gemini quota used up",
    message: "Your key has no quota left for now. Free daily limits reset every day.",
    actions: ["retry", "settings"],
  },
  model_unavailable: {
    title: "No Gemini model available",
    message: "Your key can’t use the models unveil.ai needs. Try a key from a different Google AI Studio project.",
    actions: ["settings"],
  },
  service_unavailable: {
    title: "Gemini is unavailable",
    message: "Google’s service is busy or down. Try again in a few minutes.",
    actions: ["retry"],
  },
  request_rejected: {
    title: "Google couldn’t process this request",
    message: "The review didn’t run.",
    actions: ["retry", "settings"],
  },
  network_error: {
    title: "Can’t reach Google",
    message: "Check your internet connection, then try again.",
    actions: ["retry"],
  },
  timeout: {
    title: "This took too long",
    message: "Gemini didn’t answer in time. Try again in a moment.",
    actions: ["retry"],
  },
  blocked: {
    title: "Gemini declined to review this page",
    message: "Its content filters stopped the answer, so you’ll need to read this one yourself.",
    actions: ["retry"],
  },
  bad_response: {
    title: "The review came back incomplete",
    message: "Gemini’s answer couldn’t be read, so there is no result to show. Try again.",
    actions: ["retry"],
  },
  too_little_text: {
    title: "Not enough text to review",
    message: "If the terms open in a separate window or frame, open them in their own tab first.",
    actions: ["retry"],
  },
  extension_reloaded: {
    title: "unveil.ai was updated",
    message: "Reload this page to keep using it here.",
    actions: ["reload"],
  },
  unknown: {
    title: "Something went wrong",
    message: "Try again. If it keeps happening, reload the page.",
    actions: ["retry", "reload"],
  },
} as const satisfies Record<string, ErrorCopy>;

export type ErrorCode = keyof typeof ERRORS;

export function describeError(code: ErrorCode): ErrorCopy {
  return ERRORS[code];
}
