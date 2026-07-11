/** Shared types for the unveil.ai message protocol and analysis results. */

export type Severity = "notable" | "concerning";

export interface Bullet {
  text: string;
  severity: Severity;
}

export interface AnalysisResult {
  /** False when the document is genuinely benign — no manufactured concerns. */
  concerning: boolean;
  /** What kind of document the model believes it read (e.g. "terms of service"). */
  documentType: string;
  /** 0–5 concerning clauses, plain English, one sentence each. */
  bullets: Bullet[];
  /** One-line overall read of the document, shown as the overlay summary. */
  verdict: string;
}

export interface CachedAnalysis {
  result: AnalysisResult;
  analyzedAt: number; // epoch ms
  url: string;
}

/** Signals produced by the content-script detector. */
export interface DetectionSignals {
  urlMatch: boolean;
  agreeButton: boolean;
  textShape: "none" | "weak" | "strong";
  score: number;
  detected: boolean;
}

/** Messages: content script / popup -> background */
export type BackgroundRequest =
  | {
      type: "ANALYZE";
      url: string;
      title: string;
      text: string;
      /** True when the extracted text was cut at the size cap. */
      truncated?: boolean;
      /** Bypass the cache (popup "re-analyze"). */
      force?: boolean;
    }
  | { type: "GET_CACHED"; url: string }
  | { type: "HAS_API_KEY" }
  | { type: "OPEN_OPTIONS" };

export type AnalyzeResponse =
  | { ok: true; result: AnalysisResult; fromCache: boolean; analyzedAt: number }
  | { ok: false; error: AnalyzeError; message: string };

export type AnalyzeError =
  | "no_api_key"
  | "auth_error"
  | "rate_limited"
  | "api_error"
  | "network_error";

/** Messages: popup -> content script */
export type ContentRequest =
  | { type: "GET_PAGE_STATE" }
  | { type: "ANALYZE_PAGE"; force?: boolean };

export interface PageState {
  signals: DetectionSignals;
  status: "idle" | "loading" | "done" | "error";
  result?: AnalysisResult;
  fromCache?: boolean;
  error?: { error: AnalyzeError; message: string };
}
