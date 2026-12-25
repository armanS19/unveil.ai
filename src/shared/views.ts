/**
 * The loading, result and error views. The popup and the overlay both render
 * these, so an analysis looks and reads the same wherever it is shown.
 */
import { button, el, icon } from "./dom";
import { describeError, type ErrorAction } from "./errors";
import type { AnalysisState, Finding } from "./types";

export type DoneState = Extract<AnalysisState, { status: "done" }>;
export type ErrorState = Extract<AnalysisState, { status: "error" }>;

export type RiskLevel = "concerning" | "notable" | "clear" | "not-legal";

export function riskLevel({ result }: DoneState): RiskLevel {
  if (result.findings.some((f) => f.severity === "concerning")) return "concerning";
  if (result.findings.length > 0) return "notable";
  return result.isLegalDocument ? "clear" : "not-legal";
}

/** "2 concerning clauses", also used as the minimized overlay's label. */
export function headline(state: DoneState): string {
  const { findings } = state.result;
  const concerning = findings.filter((f) => f.severity === "concerning").length;
  switch (riskLevel(state)) {
    case "concerning":
      return concerning === 1 ? "1 concerning clause" : `${concerning} concerning clauses`;
    case "notable":
      return findings.length === 1 ? "1 clause worth knowing" : `${findings.length} clauses worth knowing`;
    case "clear":
      // Never claim the whole document is fine after reading part of it.
      return state.truncated ? "Nothing concerning in the part we read" : "Nothing concerning found";
    case "not-legal":
      return "This isn’t a legal document";
  }
}

function viewTitle(text: string): HTMLElement {
  return el("h2", "view-title", text);
}

export function messageView(title: string, text: string, ...actions: HTMLElement[]): HTMLElement {
  const view = el("section", "", viewTitle(title), el("p", "view-text", text));
  if (actions.length > 0) view.append(el("div", "actions", ...actions));
  return view;
}

export function loadingView(wordCount: number): HTMLElement {
  const text =
    wordCount > 0
      ? `Checking ${wordCount.toLocaleString("en")} words for clauses that affect you.`
      : "Collecting the text from this page.";
  const progress = el("div", "progress");
  progress.setAttribute("role", "progressbar");
  progress.setAttribute("aria-label", "Reading the document");
  return el(
    "section",
    "",
    viewTitle("Reading the document"),
    el("p", "view-text", text),
    progress,
    el("p", "slow-note", "Still working. Long documents can take up to a minute."),
  );
}

const ACTION_LABELS: Record<ErrorAction, string> = {
  settings: "Open settings",
  retry: "Try again",
  reload: "Reload page",
};

export function errorView(
  state: ErrorState,
  handlers: Record<ErrorAction, () => void>,
): HTMLElement {
  const { title, message, actions } = describeError(state.error);
  const text = state.detail ? `${message} Google said: ${state.detail}` : message;
  return messageView(
    title,
    text,
    ...actions.map((action, i) =>
      button(ACTION_LABELS[action], i === 0 ? "button primary" : "button", handlers[action]),
    ),
  );
}

function findingItem(
  finding: Finding,
  open: boolean,
  onShowClause: (quote: string) => void,
): HTMLElement {
  const details = el(
    "details",
    "",
    el("summary", "", el("span", `mark ${finding.severity}`), finding.title, icon("chevron")),
  );
  details.open = open;

  const body = el("div", "finding-body", el("p", "", finding.text));
  const { quote } = finding;
  if (quote) {
    body.append(
      el("blockquote", "", el("span", "", `“${quote}”`)),
      button("Show in page", "link-button", () => onShowClause(quote)),
    );
  } else {
    body.append(
      el("p", "unquoted", "We couldn’t match this to exact wording in the document, so check it yourself."),
    );
  }
  details.append(body);
  return el("li", "finding", details);
}

export function resultView(
  state: DoneState,
  onShowClause: (quote: string) => void,
): HTMLElement {
  const { result, truncated } = state;
  const view = el("section", "", viewTitle(headline(state)));

  const fallback = {
    "not-legal": "It doesn’t read like terms or a privacy policy, so there was nothing to review.",
    clear: "The terms look ordinary.",
    notable: "",
    concerning: "",
  }[riskLevel(state)];
  const summary = result.verdict || fallback;
  if (summary) view.append(el("p", "view-text", summary));

  if (truncated) {
    view.append(
      el("p", "note", "This document is very long, so only the first part was reviewed. Clauses near the end are not covered."),
    );
  }

  const groups = [
    { severity: "concerning", title: "Concerning" },
    { severity: "notable", title: "Worth knowing" },
  ] as const;
  for (const { severity, title } of groups) {
    const findings = result.findings.filter((f) => f.severity === severity);
    if (findings.length === 0) continue;
    view.append(
      el("h3", `group-title ${severity}`, title),
      el(
        "ul",
        "findings",
        // Open the top finding so it's clear that rows expand.
        ...findings.map((f) => findingItem(f, f === result.findings[0], onShowClause)),
      ),
    );
  }
  return view;
}
