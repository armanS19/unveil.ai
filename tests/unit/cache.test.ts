import { beforeEach, describe, expect, it, vi } from "vitest";
import { clearCache, getCachedAnalysis, pruneCache, setCachedAnalysis } from "../../src/background/cache";
import type { AnalysisResult } from "../../src/shared/types";
import { installChromeMock } from "./chrome-mock";

const result: AnalysisResult = { isLegalDocument: true, documentType: "terms", verdict: "Fine.", findings: [] };
const DAY = 24 * 60 * 60 * 1000;
let mock: ReturnType<typeof installChromeMock>;

beforeEach(() => {
  mock = installChromeMock({ geminiApiKey: "KEY" });
  vi.useFakeTimers({ now: new Date("2026-01-01"), toFake: ["Date"] });
  return () => vi.useRealTimers();
});

describe("analysis cache", () => {
  it("returns a saved result for the same document", async () => {
    await setCachedAnalysis("doc", result, Date.now());
    expect((await getCachedAnalysis("doc"))?.result).toEqual(result);
  });

  it("misses when even one word of the document changes", async () => {
    await setCachedAnalysis("refunds within 30 days", result, Date.now());
    expect(await getCachedAnalysis("refunds within 10 days")).toBeNull();
  });

  it("expires after 30 days", async () => {
    await setCachedAnalysis("doc", result, Date.now());
    vi.setSystemTime(Date.now() + 30 * DAY);
    expect(await getCachedAnalysis("doc")).not.toBeNull();
    vi.setSystemTime(Date.now() + 1);
    expect(await getCachedAnalysis("doc")).toBeNull();
  });

  it("prunes expired, corrupt and old-format entries, and nothing else", async () => {
    await setCachedAnalysis("old", result, Date.now() - 31 * DAY);
    await setCachedAnalysis("new", result, Date.now());
    mock.store.set("cache:https://example.com/terms", { result, analyzedAt: Date.now() });
    mock.store.set("analysis:v2:corrupt", null);
    expect(await pruneCache()).toBe(3);
    expect(mock.store.size).toBe(2);
    expect(await getCachedAnalysis("new")).not.toBeNull();
    expect(mock.store.get("geminiApiKey")).toBe("KEY");
  });

  it("clears every result but keeps the key", async () => {
    await setCachedAnalysis("a", result, Date.now());
    await setCachedAnalysis("b", result, Date.now());
    expect(await clearCache()).toBe(2);
    expect([...mock.store.keys()]).toEqual(["geminiApiKey"]);
  });

  it("stores neither the address nor the text of the page", async () => {
    await setCachedAnalysis("secret document text", result, Date.now());
    expect(JSON.stringify([...mock.store])).not.toContain("secret document text");
  });
});
