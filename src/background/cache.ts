/**
 * Analysis results, cached in chrome.storage.local for 30 days.
 *
 * Entries are keyed by a hash of the document's text, not by its URL:
 *  - when a company edits its terms, the hash changes and we analyze again,
 *    so an old result can never be shown for new wording;
 *  - the same document at two URLs costs one API call;
 *  - no record of which pages were visited is written to disk.
 */
import type { AnalysisResult, CachedAnalysis } from "../shared/types";

/** Bump the version when the prompt or result shape changes. */
const CACHE_PREFIX = "analysis:v2:";
/** Entries written by 0.1.x, keyed by URL and in an older shape. */
const LEGACY_PREFIX = "cache:";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

async function cacheKey(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  const hex = Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0"));
  return CACHE_PREFIX + hex.join("");
}

function isFresh(entry: CachedAnalysis | undefined): entry is CachedAnalysis {
  if (typeof entry?.analyzedAt !== "number") return false;
  const age = Date.now() - entry.analyzedAt;
  return age >= 0 && age <= TTL_MS;
}

export async function getCachedAnalysis(text: string): Promise<CachedAnalysis | null> {
  const key = await cacheKey(text);
  const entry = (await chrome.storage.local.get(key))[key] as CachedAnalysis | undefined;
  return isFresh(entry) ? entry : null;
}

export async function setCachedAnalysis(
  text: string,
  result: AnalysisResult,
  analyzedAt: number,
): Promise<void> {
  const entry: CachedAnalysis = { result, analyzedAt };
  await chrome.storage.local.set({ [await cacheKey(text)]: entry });
}

async function removeEntries(
  shouldRemove: (key: string, value: unknown) => boolean,
): Promise<number> {
  const all = await chrome.storage.local.get(null);
  const keys = Object.keys(all).filter(
    (key) =>
      key.startsWith(LEGACY_PREFIX) ||
      (key.startsWith(CACHE_PREFIX) && shouldRemove(key, all[key])),
  );
  if (keys.length > 0) await chrome.storage.local.remove(keys);
  return keys.length;
}

/** Drop expired and old-format entries so the cache can't grow without bound. */
export function pruneCache(): Promise<number> {
  return removeEntries((_key, value) => !isFresh(value as CachedAnalysis | undefined));
}

/** Drop every saved result. Returns how many there were. */
export function clearCache(): Promise<number> {
  return removeEntries(() => true);
}
