/** Finds a quoted clause on the page, scrolls to it, and marks it. */
import { normalizeChar, normalizeForMatch } from "../shared/text";

const HIGHLIGHT_NAME = "unveil-ai-clause";

function findRange(quote: string): Range | null {
  const needle = normalizeForMatch(quote);
  if (!needle) return null;

  // Build the page's normalized text, remembering where each character came from.
  const origins: { node: Text; offset: number }[] = [];
  let haystack = "";
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, (node) =>
    node.parentElement?.closest("script, style, noscript, template")
      ? NodeFilter.FILTER_REJECT
      : NodeFilter.FILTER_ACCEPT,
  );
  let previousParent: Element | null = null;
  const append = (char: string, node: Text, offset: number) => {
    if (char === " " && (haystack === "" || haystack.endsWith(" "))) return;
    haystack += char;
    origins.push({ node, offset });
  };
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    // Text in different blocks is separated on screen even without whitespace.
    const block = node.parentElement?.closest("p, li, div, td, th, h1, h2, h3, h4, h5, h6, section") ?? null;
    if (block !== previousParent) append(" ", node, 0);
    previousParent = block;
    for (let i = 0; i < node.data.length; i++) {
      const char = normalizeChar(node.data[i]!);
      if (char) append(char.length === 1 ? char : char[0]!, node, i);
    }
  }

  const start = haystack.indexOf(needle);
  if (start === -1) return null;
  const first = origins[start]!;
  const last = origins[start + needle.length - 1]!;
  const range = document.createRange();
  range.setStart(first.node, first.offset);
  range.setEnd(last.node, last.offset + 1);
  return range;
}

function installHighlightStyle(): void {
  if (document.getElementById(HIGHLIGHT_NAME)) return;
  const style = document.createElement("style");
  style.id = HIGHLIGHT_NAME;
  style.textContent = `::highlight(${HIGHLIGHT_NAME}) { background-color: #f3dc8c; color: #182227; }`;
  document.head.appendChild(style);
}

/** @returns false when the clause isn't on the page, or is hidden from view */
export function showClause(quote: string): boolean {
  const range = findRange(quote);
  if (!range) return false;

  // Open any collapsed <details> around it, or there is nothing to scroll to.
  const parent = range.startContainer.parentElement;
  for (let el = parent?.closest("details"); el; el = el.parentElement?.closest("details")) {
    el.open = true;
  }
  if (range.getClientRects().length === 0) return false;

  installHighlightStyle();
  CSS.highlights.set(HIGHLIGHT_NAME, new Highlight(range));

  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
  parent?.scrollIntoView({ block: "center", behavior: reducedMotion ? "auto" : "smooth" });
  return true;
}

export function clearClause(): void {
  CSS.highlights.delete(HIGHLIGHT_NAME);
  document.getElementById(HIGHLIGHT_NAME)?.remove();
}
