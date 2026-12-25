/** Overlay interactions. */
import { ARBITRATION } from "../legal-text";
import { expect, htmlPage, TERMS, test } from "./fixtures";

test("shows the quoted clause in the page", async ({ app }) => {
  // Markup and curly quotes inside the clause must not stop it being found.
  const marked = ARBITRATION.replace("binding arbitration", "<b>binding</b>\n  <a href='#x'>arbitration</a>");
  const filler = "<p>Introductory paragraph.</p>".repeat(60);
  app.pages["/terms"] = htmlPage(
    `<main><h1>Terms of Service</h1>${filler}<p id="clause">${marked}</p>${TERMS.split("</h1>")[1]!.replaceAll(ARBITRATION, "")}`,
  );
  const { page, overlay } = await app.open("/terms");
  await overlay.expectText("Disputes go to arbitration");
  await overlay.click("Show in page");
  await expect(page.locator("#clause")).toBeInViewport();
  const highlighted = await page.evaluate(() => {
    const [range] = CSS.highlights.get("unveil-ai-clause") as unknown as Iterable<Range>;
    return range!.toString().replace(/\s+/g, " ");
  });
  expect(highlighted).toBe(ARBITRATION);

  await overlay.click("Close");
  expect(await page.evaluate(() => CSS.highlights.size)).toBe(0);
});

test("expands and collapses findings", async ({ app }) => {
  const { overlay } = await app.open("/terms");
  await overlay.expectText("have a jury decide");
  await overlay.click("Disputes go to arbitration");
  await expect.poll(() => overlay.text()).not.toContain("have a jury decide");
  await overlay.click("Your data goes to marketers");
  await overlay.expectText("advertise to you");
});

test("minimizes, reopens and stays closed after a reload", async ({ app }) => {
  const { page, overlay } = await app.open("/terms");
  await overlay.expectText("Disputes go to arbitration");
  await overlay.click("Minimize");
  await expect.poll(() => overlay.text()).toBe("2 concerning clauses");
  await page.keyboard.press("Enter"); // focus moved to the pill
  await overlay.expectText("Disputes go to arbitration");
  await page.keyboard.press("Escape");
  await expect.poll(() => overlay.text()).toBe("2 concerning clauses");
  await page.keyboard.press("Enter");
  await overlay.click("Close");
  await overlay.expectGone();
  await page.reload();
  await page.waitForTimeout(2_000);
  expect(await overlay.text()).toBeNull();
});

test("doesn't cover the agree button or block it", async ({ app }) => {
  app.pages["/terms"] = TERMS.replace(
    "</main>",
    `<button style="position:fixed;right:24px;bottom:24px" onclick="document.title='agreed'">I agree</button></main>`,
  );
  const { page, overlay } = await app.open("/terms");
  await overlay.expectText("2 concerning clauses");
  await page.getByRole("button", { name: "I agree" }).click();
  await expect(page).toHaveTitle("agreed");
});

test("fits a small window", async ({ app }) => {
  const { page, overlay } = await app.open("/terms");
  await overlay.expectText("2 concerning clauses");
  await page.setViewportSize({ width: 320, height: 400 });
  const box = await overlay.run(function () {
    const { left, right, top, bottom } = this.querySelector(".panel")!.getBoundingClientRect();
    return { left, right, top, bottom };
  });
  expect(box!.left).toBeGreaterThanOrEqual(0);
  expect(box!.top).toBeGreaterThanOrEqual(0);
  expect(box!.right).toBeLessThanOrEqual(320);
  expect(box!.bottom).toBeLessThanOrEqual(400);
});
