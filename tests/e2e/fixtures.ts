import {
  test as base,
  chromium,
  expect,
  type BrowserContext,
  type CDPSession,
  type Page,
  type Worker,
} from "@playwright/test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { geminiBody, legalText, modelAnswer } from "../legal-text";

export { expect };

const DIST = path.resolve("dist");
/** Reserved for testing, so nothing here can reach a real site. */
export const SITE = "https://site.test";

export interface GeminiCall {
  url: string;
  key: string | undefined;
  prompt: string;
}
type Reply = { status?: number; json: unknown } | "offline" | "hang";

export function htmlPage(body: string, title = "Example"): string {
  return `<!doctype html><title>${title}</title><body style="font:16px/1.6 sans-serif;max-width:70ch;margin:40px auto">${body}</body>`;
}
export const TERMS = htmlPage(`<main><h1>Terms of Service</h1><p>${legalText(12_000).replace(/\n/g, "</p><p>")}</p></main>`, "Terms");

/** Everything a test needs to drive the extension against fake sites. */
export class Harness {
  readonly calls: GeminiCall[] = [];
  /** How Gemini answers; receives the 1-based call number. */
  gemini: (call: number) => Reply | Promise<Reply> = () => ({ json: geminiBody(modelAnswer) });
  /** Site content by path. Unknown paths get the sample terms. */
  pages: Record<string, string> = {};
  headers: Record<string, string> = {};

  constructor(
    readonly context: BrowserContext,
    readonly worker: Worker,
  ) {}

  async setUp(): Promise<void> {
    await this.context.route("https://generativelanguage.googleapis.com/**", async (route) => {
      const request = route.request();
      if (request.method() === "GET") return route.fulfill({ json: { models: [] } });
      const body = request.postDataJSON() as { contents: { parts: { text: string }[] }[] };
      this.calls.push({
        url: request.url(),
        key: request.headers()["x-goog-api-key"],
        prompt: body.contents[0]!.parts[0]!.text,
      });
      const reply = await this.gemini(this.calls.length);
      if (reply === "hang") return;
      if (reply === "offline") return route.abort("internetdisconnected");
      await route.fulfill({ status: reply.status ?? 200, json: reply.json }).catch(() => {});
    });
    await this.context.route(`${SITE}/**`, (route) => {
      const { pathname } = new URL(route.request().url());
      return route.fulfill({
        contentType: "text/html",
        headers: this.headers,
        body: this.pages[pathname] ?? TERMS,
      });
    });
    await this.store({ geminiApiKey: "test-key" });
  }

  get extensionUrl(): string {
    return new URL("/", this.worker.url()).href;
  }

  store(items: Record<string, unknown>): Promise<void> {
    return this.worker.evaluate((data) => chrome.storage.local.set(data), items);
  }

  async open(pathname: string): Promise<{ page: Page; overlay: OverlayProbe }> {
    const page = await this.context.newPage();
    await page.goto(SITE + pathname);
    return { page, overlay: new OverlayProbe(page, await this.context.newCDPSession(page)) };
  }

  /**
   * Opens the popup's page in a tab, pointed at `target`. (Playwright can't
   * click the toolbar, and a popup in a tab would otherwise inspect itself.)
   */
  async openPopup(target: Page): Promise<Page> {
    await target.bringToFront();
    const tabId = await this.worker.evaluate(
      async () => (await chrome.tabs.query({ active: true, lastFocusedWindow: true }))[0]!.id,
    );
    const popup = await this.context.newPage();
    await popup.setViewportSize({ width: 360, height: 580 });
    await popup.addInitScript((id) => {
      chrome.tabs.query = () => Promise.resolve([{ id }]) as never;
      window.close = () => document.body.setAttribute("data-closed", "");
    }, tabId);
    await popup.goto(`${this.extensionUrl}src/popup/index.html`);
    return popup;
  }
}

/** Reads and clicks the overlay. Its shadow root is closed, so this uses CDP. */
export class OverlayProbe {
  constructor(
    private readonly page: Page,
    private readonly cdp: CDPSession,
  ) {}

  /** Runs `fn` with the shadow root as `this`; null when there is no overlay. */
  async run<T>(fn: (this: ShadowRoot, arg: string) => T, arg = ""): Promise<T | null> {
    interface CdpNode {
      nodeName: string;
      backendNodeId: number;
      children?: CdpNode[];
      shadowRoots?: CdpNode[];
    }
    const { root } = (await this.cdp.send("DOM.getDocument", { depth: 2, pierce: true })) as { root: CdpNode };
    const html = root.children?.find((n) => n.nodeName === "HTML");
    const host = html?.children?.find((n) => n.nodeName === "UNVEIL-AI-OVERLAY");
    const shadow = host?.shadowRoots?.[0];
    if (!shadow) return null;
    const { object } = await this.cdp.send("DOM.resolveNode", { backendNodeId: shadow.backendNodeId });
    const { result } = await this.cdp.send("Runtime.callFunctionOn", {
      objectId: object.objectId,
      functionDeclaration: fn.toString(),
      arguments: [{ value: arg }],
      returnByValue: true,
    });
    return result.value as T;
  }

  text(): Promise<string | null> {
    return this.run(function () {
      return this.querySelector<HTMLElement>(".panel, .pill")?.innerText ?? "";
    });
  }

  /** Clicks a button or finding with real mouse input. */
  async click(name: string): Promise<void> {
    const point = await this.run(function (wanted) {
      const target = [...this.querySelectorAll<HTMLElement>("button, summary")].find(
        (el) => el.checkVisibility() && [el.innerText.trim(), el.getAttribute("aria-label")].includes(wanted),
      );
      target?.scrollIntoView({ block: "nearest" });
      const box = target?.getBoundingClientRect();
      return box ? { x: box.x + box.width / 2, y: box.y + box.height / 2 } : null;
    }, name);
    if (!point) throw new Error(`No "${name}" in the overlay`);
    await this.page.mouse.click(point.x, point.y);
  }

  async expectText(expected: string | RegExp): Promise<void> {
    await expect.poll(() => this.text(), { timeout: 8_000 }).toMatch(expected);
  }

  async expectGone(): Promise<void> {
    await expect.poll(() => this.text()).toBeNull();
  }
}

interface Shared {
  /** Set in files whose tests break the browser session, to get a separate one. */
  ownBrowser: boolean;
  browserSession: { context: BrowserContext; worker: Worker };
}

/**
 * Starting and stopping Chromium takes far longer than a test does, so tests in
 * a worker share one browser. `app` puts it back to a clean state each time.
 */
export const test = base.extend<{ app: Harness }, Shared>({
  ownBrowser: [false, { scope: "worker", option: true }],

  browserSession: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      // Not in test-results: a browser that is slow to exit would keep the
      // folder locked and stall the next run while it is being emptied.
      const profile = mkdtempSync(path.join(tmpdir(), "unveil-e2e-"));
      const context = await chromium.launchPersistentContext(profile, {
        channel: "chromium", // the full browser; the headless shell has no extensions
        viewport: { width: 1280, height: 800 },
        args: [`--disable-extensions-except=${DIST}`, `--load-extension=${DIST}`],
      });
      const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent("serviceworker"));
      await use({ context, worker });
      // Chromium can take minutes to exit on a busy Windows machine. The tests
      // are done by now, so don't wait: Playwright kills it with the worker.
      await Promise.race([context.close(), new Promise((done) => setTimeout(done, 5_000))]);
      try {
        rmSync(profile, { recursive: true, force: true });
      } catch {
        /* still in use; the OS clears its temp folder eventually */
      }
    },
    { scope: "worker", timeout: 60_000 },
  ],

  app: async ({ browserSession: { context, worker } }, use) => {
    await worker.evaluate(() => chrome.storage.local.clear());
    const app = new Harness(context, worker);
    await app.setUp();
    await use(app);
    await context.unrouteAll({ behavior: "ignoreErrors" });
    // Keep one tab: Chromium exits when its last one closes.
    const blank = await context.newPage();
    await Promise.all(context.pages().filter((page) => page !== blank).map((page) => page.close()));
  },
});
