/** Reloading the extension ends the browser session's service worker for good. */
import { test } from "./fixtures";

test.use({ ownBrowser: true });

test("asks for a page reload after the extension is updated", async ({ app }) => {
  app.gemini = () => ({ status: 429, json: {} });
  const { overlay } = await app.open("/terms");
  await overlay.expectText("Too many requests");
  await app.worker.evaluate(() => chrome.runtime.reload()).catch(() => {});
  await new Promise((resolve) => setTimeout(resolve, 1_500));
  await overlay.click("Try again");
  await overlay.expectText("unveil.ai was updated");
});
