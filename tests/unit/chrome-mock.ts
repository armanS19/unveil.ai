import { vi } from "vitest";

type Listener = (message: unknown, sender: unknown, reply: (value: unknown) => void) => boolean;

/** In-memory stand-in for the chrome.* APIs the extension uses. */
export function installChromeMock(initial: Record<string, unknown> = {}) {
  const store = new Map(Object.entries(initial));
  let onMessage: Listener | undefined;
  const local = {
    get: vi.fn((key: string | null) => {
      if (key === null) return Promise.resolve(Object.fromEntries(store));
      return Promise.resolve(store.has(key) ? { [key]: store.get(key) } : {});
    }),
    set: vi.fn((items: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(items)) store.set(key, value);
      return Promise.resolve();
    }),
    remove: vi.fn((keys: string | string[]) => {
      for (const key of [keys].flat()) store.delete(key);
      return Promise.resolve();
    }),
    setAccessLevel: vi.fn(() => Promise.resolve()),
  };
  vi.stubGlobal("chrome", {
    storage: { local },
    runtime: {
      onMessage: { addListener: (listener: Listener) => (onMessage = listener) },
      onInstalled: { addListener: vi.fn() },
      onStartup: { addListener: vi.fn() },
      openOptionsPage: vi.fn(() => Promise.resolve()),
      OnInstalledReason: { INSTALL: "install" },
    },
  });
  return {
    store,
    local,
    /** Deliver a message the way chrome.runtime.sendMessage would. */
    send: (message: unknown) =>
      new Promise((resolve) => {
        if (!onMessage?.(message, {}, resolve)) resolve(undefined);
      }),
  };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status });
}
