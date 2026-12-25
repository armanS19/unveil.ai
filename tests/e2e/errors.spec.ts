/** Every failure must end in an explanation and a way forward. */
import { geminiBody, modelAnswer } from "../legal-text";
import { expect, test } from "./fixtures";

const googleError = (status: number, message: string) => ({ status, json: { error: { code: status, message } } });
const success = { json: geminiBody(modelAnswer) };

test("recovers on the same page once a key is added", async ({ app }) => {
  await app.store({ geminiApiKey: "" });
  const { page, overlay } = await app.open("/terms");
  await overlay.expectText("Add your Gemini API key");
  await app.store({ geminiApiKey: "new-key" });
  const popup = await app.openPopup(page);
  await popup.getByRole("button", { name: "Review this page" }).click();
  await expect(popup.getByRole("heading", { name: "2 concerning clauses" })).toBeVisible();
  await overlay.expectText("2 concerning clauses");
});

test("explains a rejected key", async ({ app }) => {
  app.gemini = () => googleError(401, "API key not valid. Please pass a valid API key.");
  const { overlay } = await app.open("/terms");
  await overlay.expectText("Google rejected the API key");
  const opened = app.context.waitForEvent("page");
  await overlay.click("Open settings");
  await expect((await opened).getByRole("heading", { name: "Settings" })).toBeVisible();
});

test("uses the newer model when the first isn't available to this key", async ({ app }) => {
  app.gemini = (call) => (call === 1 ? googleError(404, "no longer available to new users") : success);
  const { overlay } = await app.open("/terms");
  await overlay.expectText("2 concerning clauses");
  expect(app.calls.map((c) => c.url)).toEqual([
    expect.stringContaining("gemini-2.5-flash-lite"),
    expect.stringContaining("gemini-3.5-flash-lite"),
  ]);
});

test("offers a retry when offline", async ({ app }) => {
  app.gemini = (call) => (call === 1 ? "offline" : success);
  const { overlay } = await app.open("/terms");
  await overlay.expectText("Can’t reach Google");
  await overlay.click("Try again");
  await overlay.expectText("2 concerning clauses");
});

test("explains a rate limit", async ({ app }) => {
  app.gemini = () => googleError(429, "Resource has been exhausted");
  const { overlay } = await app.open("/terms");
  await overlay.expectText("Too many requests");
});

test("never turns a broken answer into good news", async ({ app }) => {
  app.gemini = () => ({ json: geminiBody({ isLegalDocument: true, documentType: "terms", verdict: "" }) });
  const { overlay } = await app.open("/terms");
  await overlay.expectText("The review came back incomplete");
});

test("gives up when Gemini never answers", async ({ app }) => {
  app.gemini = () => "hang";
  const { overlay } = await app.open("/terms");
  await overlay.expectText("Checking");
  await expect.poll(() => overlay.text(), { timeout: 35_000 }).toContain("This took too long");
});
