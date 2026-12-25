/**
 * Extraction of the legal document's text.
 *
 * Leaving something out is worse than including clutter: the model can ignore
 * a stray menu, but it can't warn about a clause it never saw. So we use a
 * semantic container when it clearly holds the document, and otherwise take
 * the whole page minus regions that are certainly not the document.
 */

/** About 50K tokens; well inside Gemini's context and free per-minute limit. */
export const MAX_CHARS = 200_000;

const NEVER_CONTENT =
  "script, style, noscript, template, svg, canvas, iframe, object, video, audio, select, textarea, nav, [role=navigation], [role=search]";
/** Page furniture — unless it sits inside the document itself. */
const PAGE_FURNITURE =
  "header, footer, aside, [role=banner], [role=contentinfo], [role=complementary]";
const COOKIE_BANNERS =
  "#onetrust-consent-sdk, #CybotCookiebotDialog, #usercentrics-root, [id*=cookie-banner i], [class*=cookie-banner i], [id*=cookie-consent i], [class*=cookie-consent i]";

const BLOCK_TAGS = new Set(
  "ADDRESS ARTICLE ASIDE BLOCKQUOTE DD DETAILS DIALOG DIV DL DT FIELDSET FIGURE FOOTER FORM H1 H2 H3 H4 H5 H6 HEADER HR LI MAIN OL P PRE SECTION SUMMARY TABLE TR UL".split(
    " ",
  ),
);

function isHidden(el: Element): boolean {
  if (typeof el.checkVisibility === "function") {
    if (el.checkVisibility({ visibilityProperty: true })) return false;
    // "display: contents" wrappers have no box, so they count as invisible even
    // though their children are on screen. React apps are full of them.
    return getComputedStyle(el).display !== "contents";
  }
  return el.hasAttribute("hidden");
}

/** IDs of panels opened by a button — collapsed sections of the document. */
function collapsiblePanelIds(root: Element): Set<string> {
  const ids = new Set<string>();
  for (const control of root.querySelectorAll("[aria-expanded][aria-controls]")) {
    for (const id of control.getAttribute("aria-controls")!.split(/\s+/)) ids.add(id);
  }
  return ids;
}

function readText(root: Element): string {
  const panels = collapsiblePanelIds(root);
  const parts: string[] = [];

  const visit = (el: Element, insideCollapsed: boolean): void => {
    if (el !== root) {
      if (el.matches(NEVER_CONTENT) || el.matches(COOKIE_BANNERS)) return;
      if (el.matches(PAGE_FURNITURE) && !el.closest("main, article, [role=main]")) return;
    }
    // Many policies fold their sections. That text is still part of what the
    // user agrees to, so it is read even while collapsed.
    const collapsed = insideCollapsed || el.tagName === "DETAILS" || panels.has(el.id);
    if (!collapsed && isHidden(el)) return;

    const isBlock = BLOCK_TAGS.has(el.tagName);
    if (isBlock) parts.push("\n");
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        parts.push((node.nodeValue ?? "").replace(/\s+/g, " "));
      } else if (node.nodeType === Node.ELEMENT_NODE) {
        visit(node as Element, collapsed);
      }
    }
    if (el.tagName === "BR" || isBlock) parts.push("\n");
    if (el.tagName === "TD" || el.tagName === "TH") parts.push(" ");
  };

  visit(root, false);
  return parts
    .join("")
    .split("\n")
    .map((line) => line.replace(/ +/g, " ").trim())
    .filter((line) => line.length > 0)
    .join("\n");
}

/** The page's own answer to "where is the content?", when it gives just one. */
function semanticContainer(): Element | null {
  for (const selector of ["main, [role=main]", "article"]) {
    const matches = document.querySelectorAll(selector);
    if (matches.length === 1) return matches[0]!;
  }
  return null;
}

export interface ExtractedDocument {
  text: string;
  truncated: boolean;
}

export function extractDocumentText(): ExtractedDocument {
  // lib.dom says body is never null, but XML pages don't have one.
  const body = document.body as HTMLElement | null;
  if (!body) return { text: "", truncated: false };

  const pageText = readText(body);
  const container = semanticContainer();
  const containerText = container ? readText(container) : "";
  const text = containerText.length > pageText.length * 0.5 ? containerText : pageText;

  return { text: text.slice(0, MAX_CHARS), truncated: text.length > MAX_CHARS };
}
