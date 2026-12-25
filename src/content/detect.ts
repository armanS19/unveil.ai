/**
 * Layered detection of ToS / privacy-policy pages.
 *
 * Detection decides whether page text is sent to Gemini without a click, so
 * it needs evidence that the page *contains* a legal document:
 *
 *   legal text shape    -> 1 (weak) or 3 (strong) points, and always required
 *   URL pattern         -> 2 points
 *   title or heading    -> 2 points
 *   "I agree" button    -> 2 points
 *
 * detected = has legal text && score >= 3
 */
import { countWords } from "../shared/text";
import type { DetectionSignals } from "../shared/types";

/** Whole words in a URL path or subdomain: /legal/terms, privacy.example.com */
const URL_WORD =
  /\b(terms|tos|eula|privacy|legal|conditions|policy|policies|agreement|datenschutz|agb)\b/;
/** Words run together without a separator: /termsofservice, /privacypolicy */
const URL_GLUED =
  /terms(of|and)(use|service|sale|conditions)|(privacy|cookie)(policy|notice|statement)|useragreement/;
/** Query params that sometimes select the document, as in ?page=terms */
const PAGE_PARAMS = ["page", "p", "doc", "document", "section", "view"];

const TITLE_PATTERN =
  /\b(terms (of|and|&) (use|service|sale|conditions)|(privacy|cookie|data) (policy|notice|statement)|(user|licen[cs]e|subscriber|customer|services?) agreement|conditions of (use|sale)|eula)\b/i;

const AGREE_TEXT =
  /^\s*(i\s+)?(agree|accept|consent|acknowledge)\b|\b(agree|accept)\s+(to\s+)?(the\s+)?(terms|conditions|policy|policies|agreement)\b/i;
/** Cookie banners say "Accept" too, and they are on every kind of page. */
const COOKIE_BUTTON = /\bcookies?\b|\ball\b|\bnecessary\b|\btracking\b/i;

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
  "warrant", // warranty / warranties
  "disclaim", // disclaimer / disclaims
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

const MIN_LEGAL_PHRASES = 5;
const MIN_LEGAL_CHARS = 1_200;
const STRONG_LEGAL_CHARS = 10_000;
/**
 * Legal documents keep referring to themselves: "these Terms", "this
 * Agreement". Articles *about* privacy law share the vocabulary but not that
 * habit. Measured on 20 real pages, legal ones did it at least 2.2 times per
 * 1,000 words and the others at most 0.8 times.
 */
const SELF_REFERENCE = /\b(this|these) (\w+ ){0,2}?(agreement|terms|policy|notice|statement)\b/gi;
const MIN_SELF_REFERENCES_PER_1000_WORDS = 1.4;
const SAMPLE_CHARS = 80_000;

function countLegalPhrases(text: string): number {
  const sample = text.slice(0, SAMPLE_CHARS).toLowerCase();
  return LEGAL_PHRASES.filter((phrase) => sample.includes(phrase)).length;
}

export function matchesLegalUrl(rawUrl: string): boolean {
  const url = new URL(rawUrl);
  // Subdomains count (policies.google.com); the site's own name doesn't, or
  // every page on legalzoom.com would match.
  const subdomains = url.hostname.split(".").slice(0, -2).join("/");
  const params = PAGE_PARAMS.map((name) => url.searchParams.get(name) ?? "").join("/");
  const route = /^#!?\//.test(url.hash) ? url.hash : "";
  const words = `${subdomains}/${url.pathname}/${params}/${route}`
    // "TermsOfService" -> "Terms-Of-Service"
    .replace(/([a-z])([A-Z])/g, "$1-$2")
    // \b treats "_" as a letter, so "terms_of_service" needs splitting too.
    .replace(/_/g, "-")
    .toLowerCase();
  return URL_WORD.test(words) || URL_GLUED.test(words);
}

function matchesLegalTitle(): boolean {
  // Search results repeat the query in the title: "privacy policy - Search".
  const title = /\bsearch\b/i.test(document.title) ? "" : document.title;
  const heading = document.querySelector("h1")?.textContent ?? "";
  return TITLE_PATTERN.test(title) || TITLE_PATTERN.test(heading);
}

/** A visible accept/agree control, if any. The overlay keeps clear of it. */
export function findAgreeButton(): HTMLElement | null {
  const candidates = document.querySelectorAll<HTMLElement>(
    'button, input[type="submit"], input[type="button"], a[href], [role="button"]',
  );
  for (const el of candidates) {
    const label = (el instanceof HTMLInputElement ? el.value : (el.textContent ?? "")).trim();
    if (!label || label.length > 80) continue;
    if (!AGREE_TEXT.test(label) || COOKIE_BUTTON.test(label)) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) continue;
    return el;
  }
  return null;
}

/**
 * Cheap first pass over raw text. Lets ordinary pages skip extraction, which
 * has to check the visibility of every element.
 */
export function mightBeLegalPage(rawText: string): boolean {
  if (rawText.length < MIN_LEGAL_CHARS) return false;
  // Search all of it: raw text includes inline scripts, and on some sites
  // those run to hundreds of thousands of characters before the document.
  const text = rawText.toLowerCase();
  let found = 0;
  return LEGAL_PHRASES.some((phrase) => text.includes(phrase) && ++found >= MIN_LEGAL_PHRASES);
}

export function detectTextShape(text: string): DetectionSignals["textShape"] {
  if (text.length < MIN_LEGAL_CHARS) return "none";
  const selfReferences = text.match(SELF_REFERENCE)?.length ?? 0;
  const perThousand = (selfReferences / countWords(text)) * 1000;
  if (perThousand < MIN_SELF_REFERENCES_PER_1000_WORDS) return "none";

  const phrases = countLegalPhrases(text);
  if (phrases >= 10 && text.length > STRONG_LEGAL_CHARS) return "strong";
  if (phrases >= MIN_LEGAL_PHRASES) return "weak";
  return "none";
}

/** @param documentText text from extractDocumentText(), or "" if not extracted */
export function detectLegalPage(
  documentText: string,
  agreeButton: HTMLElement | null,
): DetectionSignals {
  const textShape = detectTextShape(documentText);
  const urlMatch = matchesLegalUrl(location.href);
  const titleMatch = matchesLegalTitle();

  const score =
    (urlMatch ? 2 : 0) +
    (titleMatch ? 2 : 0) +
    (agreeButton ? 2 : 0) +
    (textShape === "strong" ? 3 : textShape === "weak" ? 1 : 0);

  return {
    urlMatch,
    titleMatch,
    agreeButton: agreeButton !== null,
    textShape,
    score,
    detected: textShape !== "none" && score >= 3,
  };
}
