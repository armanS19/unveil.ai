import { beforeEach, describe, expect, it, vi } from "vitest";
import { geminiBody, legalText, modelAnswer } from "../legal-text";
import { installChromeMock, jsonResponse } from "./chrome-mock";

const request = { type: "ANALYZE", url: "https://example.com/terms", title: "Terms", text: legalText(1_000), truncated: false, force: false };
const fetchMock = vi.fn<typeof fetch>();

async function start(store: Record<string, unknown> = { geminiApiKey: "KEY" }) {
  vi.resetModules();
  const mock = installChromeMock(store);
  await import("../../src/background/index");
  return mock;
}

beforeEach(() => {
  fetchMock.mockReset().mockImplementation(() => Promise.resolve(jsonResponse(geminiBody(modelAnswer))));
  vi.stubGlobal("fetch", fetchMock);
});

describe("service worker", () => {
  it("analyzes once, then answers from the cache", async () => {
    const { send } = await start();
    expect(await send(request)).toMatchObject({ ok: true, fromCache: false });
    expect(await send(request)).toMatchObject({ ok: true, fromCache: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("skips the cache when forced", async () => {
    const { send } = await start();
    await send(request);
    expect(await send({ ...request, force: true })).toMatchObject({ fromCache: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not cache failures", async () => {
    const { send, store } = await start();
    fetchMock.mockResolvedValueOnce(jsonResponse({}, 429));
    expect(await send(request)).toMatchObject({ ok: false });
    expect(store.size).toBe(1);
    expect(await send(request)).toMatchObject({ ok: true });
  });

  it("makes no request without a key or without enough text", async () => {
    const { send } = await start({});
    expect(await send(request)).toEqual({ ok: false, error: "no_api_key" });
    expect(await send({ ...request, text: "Hi" })).toEqual({ ok: false, error: "too_little_text" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("still delivers the result when it can't be saved", async () => {
    const { send, local } = await start();
    vi.spyOn(console, "warn").mockImplementation(() => {});
    local.set.mockRejectedValue(new Error("QUOTA_BYTES quota exceeded"));
    expect(await send(request)).toMatchObject({ ok: true });
  });

  it("answers even when storage is broken", async () => {
    const { send, local } = await start();
    vi.spyOn(console, "error").mockImplementation(() => {});
    local.get.mockRejectedValue(new Error("corrupt"));
    expect(await send(request)).toEqual({ ok: false, error: "unknown" });
    expect(await send({ type: "GET_STATUS" })).toBeUndefined();
  });

  it("reports status and keeps the key away from content scripts", async () => {
    const { send, local } = await start();
    expect(await send({ type: "GET_STATUS" })).toEqual({ hasKey: true, autoAnalyze: true });
    expect(local.setAccessLevel).toHaveBeenCalledWith({ accessLevel: "TRUSTED_CONTEXTS" });
  });
});
