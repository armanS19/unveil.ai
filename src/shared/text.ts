/**
 * Text normalization shared by quote verification (background) and quote
 * highlighting (content script). Both must agree on what counts as "the same
 * wording", so both go through normalizeChar.
 */

/** Maps typographic variants to one form. Returns "" for invisible characters. */
export function normalizeChar(char: string): string {
  if (/[\u200B-\u200D\u2060\uFEFF\u00AD]/.test(char)) return "";
  if (/\s/.test(char)) return " ";
  if (/[\u2018\u2019\u201A\u2032]/.test(char)) return "'";
  if (/[\u201C\u201D\u201E\u2033]/.test(char)) return '"';
  if (/[\u2010-\u2015\u2212]/.test(char)) return "-";
  return char.toLowerCase();
}

export function normalizeForMatch(text: string): string {
  return Array.from(text, normalizeChar).join("").replace(/ +/g, " ").trim();
}

export function countWords(text: string): number {
  return text.match(/\S+/g)?.length ?? 0;
}
