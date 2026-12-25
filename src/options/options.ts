/** Settings page: API key, automatic review, saved results. */
import "./options.css";
import { clearCache } from "../background/cache";
import { brand } from "../shared/dom";
import { clearApiKey, getApiKey, getSettings, saveSettings, setApiKey } from "../shared/storage";
import type { BackgroundRequest, KeyCheck } from "../shared/types";

function byId<T extends HTMLElement>(id: string): T {
  return document.getElementById(id) as T;
}

const keyInput = byId<HTMLInputElement>("api-key");
const toggleButton = byId<HTMLButtonElement>("toggle-visibility");
const saveButton = byId<HTMLButtonElement>("save");
const removeButton = byId<HTMLButtonElement>("remove");
const autoAnalyze = byId<HTMLInputElement>("auto-analyze");

function setStatus(id: "key-status" | "results-status", message: string, isError = false): void {
  const status = byId(id);
  status.textContent = message;
  status.classList.toggle("error", isError);
}

/** Shows that a key is saved without putting the key itself back on screen. */
function showSavedKey(key: string | null): void {
  keyInput.value = "";
  keyInput.placeholder = key ? `Saved key ending in ${key.slice(-4)}` : "Paste your key";
  saveButton.textContent = key ? "Replace key" : "Save key";
  removeButton.hidden = key === null;
}

const KEY_CHECK_MESSAGES: Record<KeyCheck, { text: string; isError: boolean }> = {
  valid: { text: "Key saved. Google accepted it, so you’re ready to go.", isError: false },
  rejected: {
    text: "Key saved, but Google rejected it. Check that you copied all of it. A new key can take a minute to become active.",
    isError: true,
  },
  unreachable: {
    text: "Key saved, but we couldn’t reach Google to check it.",
    isError: true,
  },
};

async function saveKey(): Promise<void> {
  const key = keyInput.value.trim();
  if (!key) return setStatus("key-status", "Paste a key first.", true);
  // Google has more than one key format, so only catch obvious paste mistakes
  // here and let Google judge the rest.
  if (!/^[\w.-]{20,}$/.test(key)) {
    return setStatus("key-status", "That doesn’t look like a whole API key. Copy it again from Google AI Studio.", true);
  }

  saveButton.disabled = true;
  setStatus("key-status", "Checking the key with Google…");
  try {
    await setApiKey(key);
    showSavedKey(key);
    const request: BackgroundRequest = { type: "CHECK_KEY", key };
    const check = await chrome.runtime.sendMessage<BackgroundRequest, KeyCheck | undefined>(request);
    const { text, isError } = KEY_CHECK_MESSAGES[check ?? "unreachable"];
    setStatus("key-status", text, isError);
  } catch {
    setStatus("key-status", "The key couldn’t be saved. Try again.", true);
  } finally {
    saveButton.disabled = false;
  }
}

byId("key-form").addEventListener("submit", (event) => {
  event.preventDefault();
  void saveKey();
});

removeButton.addEventListener("click", () => {
  void clearApiKey().then(() => {
    showSavedKey(null);
    setStatus("key-status", "Key removed from this browser.");
  });
});

toggleButton.addEventListener("click", () => {
  const reveal = keyInput.type === "password";
  keyInput.type = reveal ? "text" : "password";
  toggleButton.textContent = reveal ? "Hide" : "Show";
});

autoAnalyze.addEventListener("change", () => {
  void saveSettings({ autoAnalyze: autoAnalyze.checked });
});

byId("clear-results").addEventListener("click", () => {
  void clearCache().then((count) => {
    const message =
      count === 0 ? "There are no saved results." : `Deleted ${count} saved ${count === 1 ? "result" : "results"}.`;
    setStatus("results-status", message);
  });
});

async function init(): Promise<void> {
  byId("header").append(brand());
  const [key, settings] = await Promise.all([getApiKey(), getSettings()]);
  showSavedKey(key);
  autoAnalyze.checked = settings.autoAnalyze;
}

void init();
