/**
 * Extraction of the legal document's main text.
 *
 * ToS pages are long prose documents, so the main content block is almost
 * always the element holding the large majority of the page's text. We check
 * semantic containers first (<main>, <article>, [role=main]), then fall back
 * to the densest large block, then to document.body.
 */

/** Hard cap on what we send for analysis (~12–15K tokens). */
const MAX_CHARS = 48_000;

const CONTAINER_SELECTORS = ["main", "article", '[role="main"]'];

function textLength(el: Element): number {
  return (el as HTMLElement).innerText?.length ?? 0;
}

function pickMainContainer(): HTMLElement {
  const body = document.body;
  const bodyLen = textLength(body) || 1;

  // 1. Semantic containers that hold most of the page text.
  for (const selector of CONTAINER_SELECTORS) {
    const el = document.querySelector<HTMLElement>(selector);
    if (el && textLength(el) / bodyLen > 0.5) return el;
  }

  // 2. Densest direct region: walk down from body while a single child
  //    still holds most of the text — trims navs, footers and sidebars.
  let node: HTMLElement = body;
  for (let depth = 0; depth < 8; depth++) {
    const children = Array.from(node.children).filter(
      (c): c is HTMLElement => c instanceof HTMLElement,
    );
    const dominant = children.find(
      (c) => textLength(c) / (textLength(node) || 1) > 0.75,
    );
    if (!dominant) break;
    node = dominant;
  }
  return node;
}

function normalize(text: string): string {
  return text
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .split("\n")
    .map((line) => line.trim())
    .join("\n")
    .trim();
}

export interface ExtractedDocument {
  text: string;
  truncated: boolean;
  sourceLength: number;
}

export function extractDocumentText(): ExtractedDocument {
  const container = pickMainContainer();
  const raw = normalize(container.innerText ?? "");
  const truncated = raw.length > MAX_CHARS;
  return {
    text: truncated ? raw.slice(0, MAX_CHARS) : raw,
    truncated,
    sourceLength: raw.length,
  };
}
