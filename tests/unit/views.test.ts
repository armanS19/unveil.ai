// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { pickCorner } from "../../src/content/overlay";
import { ERRORS, type ErrorCode } from "../../src/shared/errors";
import type { AnalysisResult } from "../../src/shared/types";
import { errorView, headline, resultView, riskLevel, type DoneState } from "../../src/shared/views";

const done = (result: Partial<AnalysisResult>, truncated = false): DoneState => ({
  status: "done",
  fromCache: false,
  analyzedAt: 0,
  truncated,
  result: { isLegalDocument: true, documentType: "terms", verdict: "", findings: [], ...result },
});
const finding = { severity: "concerning", title: "T", text: "X", quote: "the clause" } as const;

describe("result view", () => {
  it("never calls a partly read document clean", () => {
    expect(headline(done({}))).toBe("Nothing concerning found");
    expect(headline(done({}, true))).toBe("Nothing concerning in the part we read");
    expect(resultView(done({}, true), vi.fn()).textContent).toContain("only the first part was reviewed");
  });

  it("tells a non-legal page apart from a clean document", () => {
    expect(riskLevel(done({ isLegalDocument: false }))).toBe("not-legal");
  });

  it("renders model text as text, not markup", () => {
    const view = resultView(done({ findings: [{ ...finding, text: "<img src=x onerror=alert(1)>" }] }), vi.fn());
    expect(view.querySelector("img")).toBeNull();
    expect(view.textContent).toContain("<img src=x");
  });

  it("offers to show a clause only when its quote was verified", () => {
    const onShow = vi.fn();
    const view = resultView(done({ findings: [finding, { ...finding, quote: null }] }), onShow);
    const buttons = view.querySelectorAll("button");
    expect(buttons).toHaveLength(1);
    buttons[0]!.click();
    expect(onShow).toHaveBeenCalledWith("the clause");
  });
});

it("every error offers a way forward", () => {
  const handlers = { retry: vi.fn(), settings: vi.fn(), reload: vi.fn() };
  for (const error of Object.keys(ERRORS) as ErrorCode[]) {
    expect(errorView({ status: "error", error }, handlers).querySelector("button")).not.toBeNull();
  }
});

it("the overlay avoids the agree button", () => {
  const viewport = { width: 1280, height: 800 };
  const at = (left: number, bottom: number) => ({ left, right: left + 120, bottom });
  expect(pickCorner(null, viewport)).toBe("bottom-right");
  expect(pickCorner(at(1100, 100), viewport)).toBe("bottom-right");
  expect(pickCorner(at(1100, 780), viewport)).toBe("bottom-left");
  expect(pickCorner({ left: 20, right: 1260, bottom: 780 }, viewport)).toBe("top-right");
});
