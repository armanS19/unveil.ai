// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { extractDocumentText, MAX_CHARS } from "../../src/content/extract";
import { legalText } from "../legal-text";

function extract(html: string) {
  document.body.innerHTML = html;
  return extractDocumentText();
}
const LEGAL = legalText(5_000);

describe("extractDocumentText", () => {
  it("uses <main> when it holds the document", () => {
    const { text } = extract(`<div>Promo banner</div><main><p>${LEGAL}</p></main>`);
    expect(text).toContain("binding arbitration");
    expect(text).not.toContain("Promo banner");
  });

  it("drops menus, footers, cookie banners and scripts when there is no <main>", () => {
    const { text } = extract(
      `<nav>MENU</nav><header>HEADER</header><div><p>${LEGAL}</p></div>
       <div class="cookie-banner">BANNER</div><script>SCRIPT</script><footer>FOOTER</footer>`,
    );
    expect(text).toContain("binding arbitration");
    for (const junk of ["MENU", "HEADER", "BANNER", "SCRIPT", "FOOTER"]) expect(text).not.toContain(junk);
  });

  it("keeps a heading or footnote that belongs to the document", () => {
    const { text } = extract(
      `<article><header>Effective May 1</header><p>${LEGAL}</p><footer>Annex A</footer></article>`,
    );
    expect(text).toContain("Effective May 1");
    expect(text).toContain("Annex A");
  });

  it("keeps every level of a deeply nested document", () => {
    let html = `<p>${LEGAL}</p>`;
    for (let i = 0; i < 6; i++) html = `<div>${html}<section>LEVEL${i} ${"more terms ".repeat(200)}</section></div>`;
    const { text } = extract(html);
    for (let i = 0; i < 6; i++) expect(text).toContain(`LEVEL${i}`);
  });

  it("keeps all sections when each one is its own <article>", () => {
    const { text } = extract(`<article>${LEGAL}</article><article>SECOND PART</article>`);
    expect(text).toContain("SECOND PART");
  });

  it("reads collapsed sections but not hidden elements", () => {
    const { text } = extract(
      `<main><p>${LEGAL}</p>
       <button aria-expanded="false" aria-controls="p1">Disputes</button><div id="p1" hidden>FOLDED CLAUSE</div>
       <details><summary>More</summary><p hidden>DETAILS CLAUSE</p></details>
       <div hidden>HIDDEN</div></main>`,
    );
    expect(text).toContain("FOLDED CLAUSE");
    expect(text).toContain("DETAILS CLAUSE");
    expect(text).not.toContain("HIDDEN");
  });

  it("separates blocks and collapses source whitespace", () => {
    const { text } = extract("<h1>Terms</h1><p>One\n   two&nbsp;three</p><ul><li>A</li><li>B</li></ul>x<br>y");
    expect(text).toBe("Terms\nOne two three\nA\nB\nx\ny");
  });

  it("reports when a document is cut", () => {
    expect(extract(`<main>${LEGAL}</main>`).truncated).toBe(false);
    const long = extract(`<main>${"word ".repeat(MAX_CHARS / 4)}</main>`);
    expect(long.truncated).toBe(true);
    expect(long.text).toHaveLength(MAX_CHARS);
  });

  it("copes with an empty page", () => {
    expect(extract("")).toEqual({ text: "", truncated: false });
    vi.spyOn(document, "body", "get").mockReturnValue(null as never); // XML page
    expect(extractDocumentText()).toEqual({ text: "", truncated: false });
  });
});
