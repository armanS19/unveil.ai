/** Thin wrappers around chrome.storage.local for the API key. */

const API_KEY_STORAGE_KEY = "anthropicApiKey";

export async function getApiKey(): Promise<string | null> {
  const record = await chrome.storage.local.get(API_KEY_STORAGE_KEY);
  const key = record[API_KEY_STORAGE_KEY];
  return typeof key === "string" && key.length > 0 ? key : null;
}

export async function setApiKey(key: string): Promise<void> {
  await chrome.storage.local.set({ [API_KEY_STORAGE_KEY]: key });
}

export async function clearApiKey(): Promise<void> {
  await chrome.storage.local.remove(API_KEY_STORAGE_KEY);
}
