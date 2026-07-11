/**
 * Layered detection of ToS / privacy-policy pages.
 *
 * Three independent signals are combined into a score so that no single weak
 * signal fires on its own (reduces false positives) while any two together,
 * or one very strong one, is enough (reduces false negatives):
 *
 *   URL pattern        -> 2 points
 *   "I agree" button   -> 2 points
 *   legal text shape   -> 1 (weak) or 3 (strong) points
 *
 * detected = score >= 3
 */
import type { DetectionSignals } from "../shared/types";

const URL_PATTERN =
  /\b(terms|tos|eula|privacy|legal|conditions|policy|policies|agreement|user-agreement|datenschutz|agb)\b/i;

const AGREE_TEXT =
  /^\s*(i\s+)?(agree|accept|consent|acknowledge)\b|\b(agree|accept)\s+(to\s+)?(the\s+)?(terms|conditions|policy|policies|agreement)\b/i;

/** Distinct phrases that give a document its "legal shape". */
const LEGAL_PHRASES = [
  "terms of service",
  "terms of use",
  "terms and conditions",
  "privacy policy",
  "personal data",
  "personal information",
  "we collect",
  "third part", // third party / third parties
  "arbitration",
  "class action",
  "governing law",
  "limitation of liability",
  "intellectual property",
  "termination",
  "data protection",
  "warranty",
  "disclaimer",
  "indemnif", // indemnify / indemnification
  "jurisdiction",
  "automatic renewal",
  "auto-renew",
  "opt out",
  "your rights",
  "gdpr",
  "ccpa",
  "cookies",
];

function detectUrl(): boolean {
  const haystack = `${location.hostname}${location.pathname}${location.search}`;
  // Normalize separators so "terms_of_service" and "TermsOfService" both match.
  const normalized = haystack
    .replace(/[_.]/g, "-")
    .replace(/([a-z])([A-Z])/g, "$1-$2")
    .toLowerCase();
  return URL_PATTERN.test(normalized);
}

/** Find a visible accept/agree control, if any. Returned element is used to anchor the overlay. */
export function findAgreeButton(): HTMLElement | null {
  const candidates = document.querySelectorAll<HTMLElement>(
    'button, input[type="submit"], input[type="button"], a[href], [role="button"]',
  );
  for (const el of candidates) {
    const label =
      el instanceof HTMLInputElement
        ? el.value
        : (el.textContent ?? "").trim();
    if (!label || label.length > 80) continue;
    if (!AGREE_TEXT.test(label)) continue;
    // Skip invisible controls.
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    return el;
  }
  return null;
}

function detectTextShape(bodyText: string): "none" | "weak" | "strong" {
  if (bodyText.length < 4000) return "none";
  const sample = bodyText.slice(0, 80_000).toLowerCase();
  let hits = 0;
  for (const phrase of LEGAL_PHRASES) {
    if (sample.includes(phrase)) hits++;
  }
  if (hits >= 10 && bodyText.length > 10_000) return "strong";
  if (hits >= 5) return "weak";
  return "none";
}

export function detectLegalPage(): DetectionSignals & {
  agreeButtonEl: HTMLElement | null;
} {
  const bodyText = document.body?.innerText ?? "";
  const urlMatch = detectUrl();
  const agreeButtonEl = findAgreeButton();
  const textShape = detectTextShape(bodyText);

  const score =
    (urlMatch ? 2 : 0) +
    (agreeButtonEl ? 2 : 0) +
    (textShape === "strong" ? 3 : textShape === "weak" ? 1 : 0);

  return {
    urlMatch,
    agreeButton: agreeButtonEl !== null,
    textShape,
    score,
    detected: score >= 3,
    agreeButtonEl,
  };
}
