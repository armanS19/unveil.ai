/** Popup and settings page. */
import { ARBITRATION } from "../legal-text";
import { expect, htmlPage, test } from "./fixtures";

test("popup shows the page's result and can show a clause", async ({ app }) => {
  const { page, overlay } = await app.open("/terms");
  await overlay.expectText("2 concerning clauses");
  const popup = await app.openPopup(page);
  await expect(popup.getByText("site.test")).toBeVisible();
  await expect(popup.getByText("Terms of service", { exact: true })).toBeVisible();
  await expect(popup.getByRole("heading", { name: "Worth knowing" })).toBeVisible();
  await expect(popup.getByText(ARBITRATION)).toBeVisible();
  await popup.getByRole("button", { name: "Show in page" }).click();
  await expect(popup.locator("body")).toHaveAttribute("data-closed", "");
});

test("popup follows a running review and can run it again", async ({ app }) => {
  const { page, overlay } = await app.open("/terms");
  await overlay.expectText("2 concerning clauses");
  const popup = await app.openPopup(page);
  await popup.getByRole("button", { name: "Review again" }).click();
  await expect(popup.getByRole("heading", { name: "2 concerning clauses" })).toBeVisible();
  await expect.poll(() => app.calls.length).toBe(2);
});

test("popup can review a page that wasn't detected", async ({ app }) => {
  app.pages["/shop"] = htmlPage(`<h1>Shop</h1><p>${"Lovely things for sale. ".repeat(40)}</p>`);
  const { page } = await app.open("/shop");
  const popup = await app.openPopup(page);
  await expect(popup.getByText("No legal document found here")).toBeVisible();
  await popup.getByRole("button", { name: "Review anyway" }).click();
  await expect(popup.getByRole("heading", { name: "2 concerning clauses" })).toBeVisible();
});

test("a review started from the popup reopens a closed overlay", async ({ app }) => {
  const { page, overlay } = await app.open("/terms");
  await overlay.expectText("2 concerning clauses");
  await overlay.click("Close");
  await overlay.expectGone();
  const popup = await app.openPopup(page);
  await popup.getByRole("button", { name: "Review again" }).click();
  await overlay.expectText("2 concerning clauses");
});

test("popup explains pages it can't read", async ({ app }) => {
  const page = await app.context.newPage();
  await page.goto("chrome://version");
  const popup = await app.openPopup(page);
  await expect(popup.getByText("Can’t read this page")).toBeVisible();
});

test("settings accept both kinds of Google key, and never show a saved one", async ({ app }) => {
  const page = await app.context.newPage();
  await page.goto(`${app.extensionUrl}src/options/index.html`);
  const input = page.getByLabel("API key", { exact: true });

  await input.fill("too short");
  await page.getByRole("button", { name: "Replace key" }).click();
  await expect(page.getByText("doesn’t look like a whole API key")).toBeVisible();

  for (const key of ["AIzaSyExampleExampleExample1234", "AQ.Ab8Example_Example-Example5678"]) {
    await input.fill(key);
    await input.press("Enter");
    await expect(page.getByText("Google accepted it")).toBeVisible();
    await expect(input).toHaveValue("");
    await expect(input).toHaveAttribute("placeholder", `Saved key ending in ${key.slice(-4)}`);
  }

  await page.getByRole("button", { name: "Remove key" }).click();
  await expect(page.getByText("Key removed")).toBeVisible();
});

test("settings control automatic review and saved results", async ({ app }) => {
  const { overlay } = await app.open("/terms");
  await overlay.expectText("2 concerning clauses");

  const page = await app.context.newPage();
  await page.goto(`${app.extensionUrl}src/options/index.html`);
  await page.getByRole("button", { name: "Delete saved results" }).click();
  await expect(page.getByText("Deleted 1 saved result.")).toBeVisible();

  const auto = page.getByRole("checkbox", { name: /Review legal documents/ });
  await expect(auto).toBeChecked();
  await auto.uncheck();
  await page.reload();
  await expect(auto).not.toBeChecked();
});
