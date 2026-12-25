/**
 * Turns the model's JSON into an AnalysisResult, or null if it can't be trusted.
 *
 * The rule here is "never reassure by accident". A malformed answer must
 * become an error, because the alternative — treating missing findings as "no
 * findings" — would tell someone a harmful contract is fine.
 */
import { normalizeForMatch } from "../shared/text";
import type { AnalysisResult, Finding } from "../shared/types";

export const MAX_FINDINGS = 5;
/** Shorter quotes match by coincidence and prove nothing. */
const MIN_QUOTE_CHARS = 12;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanString(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function parseFinding(raw: unknown, normalizedDocument: string): Finding | null {
  if (!isRecord(raw)) return null;
  const text = cleanString(raw.text);
  if (!text) return null;

  const quote = cleanString(raw.quote).replace(/^["“”]+|["“”]+$/g, "");
  const needle = normalizeForMatch(quote);
  const verified = needle.length >= MIN_QUOTE_CHARS && normalizedDocument.includes(needle);

  return {
    severity: raw.severity === "concerning" ? "concerning" : "notable",
    title: cleanString(raw.title) || text,
    text,
    quote: verified ? quote : null,
  };
}

export function parseAnalysis(json: string, documentText: string): AnalysisResult | null {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return null;
  }
  if (!isRecord(raw) || !Array.isArray(raw.findings)) return null;
  if (typeof raw.isLegalDocument !== "boolean") return null;

  const normalizedDocument = normalizeForMatch(documentText);
  const findings = raw.findings
    .map((finding) => parseFinding(finding, normalizedDocument))
    .filter((finding) => finding !== null);
  // The model reported problems but none were readable: that is not "all clear".
  if (raw.findings.length > 0 && findings.length === 0) return null;

  // Stable sort: concerning first, otherwise keep the model's order.
  const rank = (f: Finding) => (f.severity === "concerning" ? 0 : 1);
  findings.sort((a, b) => rank(a) - rank(b));

  return {
    isLegalDocument: raw.isLegalDocument || findings.length > 0,
    documentType: cleanString(raw.documentType) || "document",
    verdict: cleanString(raw.verdict),
    findings: findings.slice(0, MAX_FINDINGS),
  };
}
