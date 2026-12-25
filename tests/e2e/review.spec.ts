/** The main flow: detect, extract, analyze, show, cache. */
import { ARBITRATION, geminiBody, legalText, modelAnswer } from "../legal-text";
import { expect, htmlPage, SITE, TERMS, test } from "./fixtures";

test("reviews a legal page without being asked", async ({ app }) => {
  const { overlay } = await app.open("/terms?token=SECRET");
  await overlay.expectText("2 concerning clauses");
  await overlay.expectText("Disputes go to arbitration");
  expect(app.calls).toHaveLength(1);
  expect(app.calls[0]!.key).toBe("test-key");
  expect(app.calls[0]!.url).not.toContain("test-key");
  expect(app.calls[0]!.prompt).toContain(ARBITRATION);
  expect(app.calls[0]!.prompt).not.toContain("SECRET");
});

test("uses the saved result on a repeat visit, and a new one when the document changes", async ({ app }) => {
  const { page, overlay } = await app.open("/terms");
  await overlay.expectText("2 concerning clauses");
  await page.reload();
  await overlay.expectText("2 concerning clauses");
  expect(app.calls).toHaveLength(1);

  app.pages["/terms"] = TERMS.replace("Terms of Service", "Terms of Service, updated");
  await page.reload();
  await overlay.expectText("2 concerning clauses");
  expect(app.calls).toHaveLength(2);
});

test("leaves ordinary pages alone, even with a cookie banner and a legal-looking address", async ({ app }) => {
  const results = "Private search result about privacy policy and terms of service for your account. ".repeat(80);
  app.pages["/privacy/search"] = htmlPage(`<h1>Results</h1><p>${results}</p><button>Accept all cookies</button>`);
  const { page, overlay } = await app.open("/privacy/search?q=privacy+policy");
  await page.waitForTimeout(2_500);
  expect(await overlay.text()).toBeNull();
  expect(app.calls).toHaveLength(0);
});

test("finds a document that renders late on a page that never stops changing", async ({ app }) => {
  app.pages["/app"] = htmlPage(`<div id="tick"></div><div id="root"></div><script>
    setInterval(() => tick.replaceChildren(String(Date.now())), 100);
    setTimeout(() => root.innerHTML = ${JSON.stringify(`<h1>Privacy Policy</h1><p>${legalText(3_000)}</p>`)}, 2000);
  </script>`);
  const { overlay } = await app.open("/app");
  await overlay.expectText("2 concerning clauses");
});

test("follows single-page navigation", async ({ app }) => {
  const { page, overlay } = await app.open("/terms");
  await overlay.expectText("2 concerning clauses");

  await page.evaluate(() => {
    history.pushState({}, "", "/home");
    document.body.innerHTML = "<h1>Welcome</h1>";
  });
  await overlay.expectGone();

  app.gemini = () => ({ json: geminiBody({ ...modelAnswer, findings: [] }) });
  await page.evaluate((text) => {
    history.pushState({}, "", "/privacy");
    document.body.innerHTML = `<h1>Privacy policy</h1><p>${text}</p>`;
  }, legalText(3_000));
  await overlay.expectText("Nothing concerning found");
});

test("keeps the result when only the address changes", async ({ app }) => {
  const { page, overlay } = await app.open("/terms");
  await overlay.expectText("2 concerning clauses");
  await page.evaluate(() => history.pushState({}, "", "/terms?tab=2"));
  await page.waitForTimeout(1_500);
  expect(await overlay.text()).toContain("2 concerning clauses");
  expect(app.calls).toHaveLength(1);
});

test("waits for slow single-page content before reviewing again", async ({ app }) => {
  const { page, overlay } = await app.open("/terms");
  await overlay.expectText("2 concerning clauses");
  await page.evaluate((text) => {
    history.pushState({}, "", "/privacy");
    setTimeout(() => (document.body.innerHTML = `<h1>Privacy policy</h1><p>SECOND DOCUMENT ${text}</p>`), 1_500);
  }, legalText(3_000));
  await expect.poll(() => app.calls.length).toBe(2);
  expect(app.calls[1]!.prompt).toContain("SECOND DOCUMENT");
});

test("drops an answer that arrives after the user has moved on", async ({ app }) => {
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  app.gemini = async () => (await held, { json: geminiBody(modelAnswer) });
  const { page, overlay } = await app.open("/terms");
  await overlay.expectText("Checking");
  await page.evaluate(() => {
    history.pushState({}, "", "/home");
    document.body.innerHTML = "<h1>Welcome</h1>";
  });
  await overlay.expectGone();
  answer();
  await page.waitForTimeout(1_000);
  expect(await overlay.text()).toBeNull();
});

test("survives a reload in the middle of a review", async ({ app }) => {
  app.gemini = async () => {
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    return { json: geminiBody(modelAnswer) };
  };
  const { page, overlay } = await app.open("/terms");
  await overlay.expectText("Checking");
  await page.reload();
  await overlay.expectText("2 concerning clauses");
});

test("sends the end of a long document", async ({ app }) => {
  app.pages["/terms"] = TERMS.replace("</main>", `<p>${legalText(80_000)}</p><p>FINAL CLAUSE</p></main>`);
  const { overlay } = await app.open("/terms");
  await overlay.expectText("2 concerning clauses");
  expect(app.calls[0]!.prompt).toContain("FINAL CLAUSE");
});

test("reads through display: contents wrappers and skips hidden text", async ({ app }) => {
  app.pages["/terms"] = htmlPage(
    `<div style="display:contents"><div><div style="display:contents"><h1>Terms of Service</h1><p>${legalText(3_000)}</p></div></div></div>
     <p style="display:none">HIDDEN ONE</p><p style="visibility:hidden">HIDDEN TWO</p>`,
  );
  const { overlay } = await app.open("/terms");
  await overlay.expectText("2 concerning clauses");
  expect(app.calls[0]!.prompt).toContain(ARBITRATION);
  expect(app.calls[0]!.prompt).not.toContain("HIDDEN");
});

test("works on a page with a strict content security policy", async ({ app }) => {
  app.headers = { "content-security-policy": "default-src 'none'; require-trusted-types-for 'script'" };
  const { page, overlay } = await app.open("/terms");
  await overlay.expectText("2 concerning clauses");
  const style = await overlay.run(function () {
    const panel = getComputedStyle(this.querySelector(".panel")!);
    return `${panel.position} ${panel.width}`;
  });
  expect(style).toBe("fixed 360px");
  await overlay.click("Show in page");
  // A stylesheet blocked by the policy would be there but have no rules.
  const highlight = () =>
    page.evaluate(() => {
      const style = document.getElementById("unveil-ai-clause") as HTMLStyleElement | null;
      return { marked: CSS.highlights.has("unveil-ai-clause"), rules: style?.sheet?.cssRules.length };
    });
  await expect.poll(highlight).toEqual({ marked: true, rules: 1 });
});

test("with automatic review off, sends nothing until asked", async ({ app }) => {
  await app.store({ settings: { autoAnalyze: false } });
  const { overlay } = await app.open("/terms");
  await overlay.expectText("This looks like a legal document");
  expect(app.calls).toHaveLength(0);
  await overlay.click("Review this page");
  await overlay.expectText("2 concerning clauses");
});

test("keeps the API key out of reach of content scripts", async ({ app }) => {
  const { page, overlay } = await app.open("/terms");
  await overlay.expectText("2 concerning clauses");
  const cdp = await app.context.newCDPSession(page);
  const contexts: { id: number; origin: string }[] = [];
  cdp.on("Runtime.executionContextCreated", ({ context }) => contexts.push(context));
  await cdp.send("Runtime.enable");
  const isolated = contexts.find((c) => c.origin.startsWith("chrome-extension://"))!;
  const { result } = await cdp.send("Runtime.evaluate", {
    contextId: isolated.id,
    awaitPromise: true,
    returnByValue: true,
    expression: "chrome.storage.local.get(null).then(JSON.stringify, (e) => 'denied: ' + e.message)",
  });
  expect(result.value).toContain("denied");
  expect(page.url()).toContain(SITE);
});
