/** Typed access to the API key and settings in chrome.storage.local. */
import type { Settings } from "./types";

const API_KEY = "geminiApiKey";
const SETTINGS = "settings";

const DEFAULT_SETTINGS: Settings = { autoAnalyze: true };

export async function getApiKey(): Promise<string | null> {
  const key: unknown = (await chrome.storage.local.get(API_KEY))[API_KEY];
  return typeof key === "string" && key.length > 0 ? key : null;
}

export async function setApiKey(key: string): Promise<void> {
  await chrome.storage.local.set({ [API_KEY]: key });
}

export async function clearApiKey(): Promise<void> {
  await chrome.storage.local.remove(API_KEY);
}

export async function getSettings(): Promise<Settings> {
  const saved = (await chrome.storage.local.get(SETTINGS))[SETTINGS] as
    | Partial<Settings>
    | undefined;
  return { ...DEFAULT_SETTINGS, ...saved };
}

export async function saveSettings(settings: Settings): Promise<void> {
  await chrome.storage.local.set({ [SETTINGS]: settings });
}
