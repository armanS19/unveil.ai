/**
 * Per-URL cache of analysis results in chrome.storage.local.
 *
 * ToS pages change rarely, so results are kept for 30 days — revisiting a
 * page is instant and costs no API call. Keys are normalized (no hash, no
 * tracking params) so shared links land on the same entry.
 */
import type { AnalysisResult, CachedAnalysis } from "../shared/types";

const CACHE_PREFIX = "cache:";
const TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const TRACKING_PARAMS = /^(utm_|gclid$|fbclid$|ref$|mc_)/;

export function normalizeUrl(rawUrl: string): string {
  try {
    const url = new URL(rawUrl);
    url.hash = "";
    for (const param of [...url.searchParams.keys()]) {
      if (TRACKING_PARAMS.test(param)) url.searchParams.delete(param);
    }
    url.searchParams.sort();
    return url.toString();
  } catch {
    return rawUrl;
  }
}

function cacheKey(url: string): string {
  return CACHE_PREFIX + normalizeUrl(url);
}

export async function getCachedAnalysis(url: string): Promise<CachedAnalysis | null> {
  const key = cacheKey(url);
  const record = await chrome.storage.local.get(key);
  const entry = record[key] as CachedAnalysis | undefined;
  if (!entry) return null;
  if (Date.now() - entry.analyzedAt > TTL_MS) {
    await chrome.storage.local.remove(key);
    return null;
  }
  return entry;
}

export async function setCachedAnalysis(
  url: string,
  result: AnalysisResult,
  analyzedAt: number,
): Promise<void> {
  const entry: CachedAnalysis = { result, analyzedAt, url: normalizeUrl(url) };
  await chrome.storage.local.set({ [cacheKey(url)]: entry });
}

/** Drop expired entries so the cache doesn't grow unbounded. */
export async function pruneExpired(): Promise<void> {
  const all = await chrome.storage.local.get(null);
  const now = Date.now();
  const expired = Object.entries(all)
    .filter(
      ([key, value]) =>
        key.startsWith(CACHE_PREFIX) &&
        now - ((value as CachedAnalysis)?.analyzedAt ?? 0) > TTL_MS,
    )
    .map(([key]) => key);
  if (expired.length > 0) await chrome.storage.local.remove(expired);
}
