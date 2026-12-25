/** Shared types for the unveil.ai message protocol and analysis results. */
import type { ErrorCode } from "./errors";

export type Severity = "notable" | "concerning";

export interface Finding {
  severity: Severity;
  /** A few words naming the clause, shown while the finding is collapsed. */
  title: string;
  /** One plain-English sentence explaining what the clause does to the user. */
  text: string;
  /**
   * The clause's own wording. Null when the model's quote could not be found
   * in the document — we never show a quote we haven't verified.
   */
  quote: string | null;
}

export interface AnalysisResult {
  /** False when the page turned out not to be a legal document at all. */
  isLegalDocument: boolean;
  /** Short label such as "terms of service". */
  documentType: string;
  /** One-sentence overall read of the document. */
  verdict: string;
  /** 0–5 findings, concerning ones first. Empty means nothing stood out. */
  findings: Finding[];
}

export interface CachedAnalysis {
  result: AnalysisResult;
  analyzedAt: number; // epoch ms
}

export interface AnalyzeFailure {
  ok: false;
  error: ErrorCode;
  /** Google's own explanation, when it adds something ours can't. */
  detail?: string;
}

export type AnalyzeResponse =
  | { ok: true; result: AnalysisResult; fromCache: boolean; analyzedAt: number }
  | AnalyzeFailure;

/** Signals produced by the content-script detector. */
export interface DetectionSignals {
  urlMatch: boolean;
  titleMatch: boolean;
  agreeButton: boolean;
  textShape: "none" | "weak" | "strong";
  score: number;
  detected: boolean;
}

/** What the content script knows about analysis of the current page. */
export type AnalysisState =
  | { status: "idle" }
  | { status: "loading"; wordCount: number }
  | {
      status: "done";
      result: AnalysisResult;
      fromCache: boolean;
      analyzedAt: number;
      /** True when the document was longer than we send, so only part was read. */
      truncated: boolean;
    }
  | { status: "error"; error: ErrorCode; detail?: string };

export interface PageState {
  host: string;
  signals: DetectionSignals;
  analysis: AnalysisState;
}

export interface Settings {
  /** Analyze detected documents without waiting for a click. */
  autoAnalyze: boolean;
}

export type KeyCheck = "valid" | "rejected" | "unreachable";

/** Messages: content script / popup / options -> background */
export type BackgroundRequest =
  | {
      type: "ANALYZE";
      url: string;
      title: string;
      text: string;
      truncated: boolean;
      /** Skip the cache ("Review again"). */
      force: boolean;
    }
  | { type: "GET_STATUS" }
  | { type: "CHECK_KEY"; key: string }
  | { type: "OPEN_OPTIONS" };

/** Reply to GET_STATUS. */
export interface ExtensionStatus extends Settings {
  hasKey: boolean;
}

/** Messages: popup -> content script */
export type ContentRequest =
  | { type: "GET_PAGE_STATE" }
  | { type: "ANALYZE_PAGE"; force: boolean }
  | { type: "SHOW_CLAUSE"; quote: string };
