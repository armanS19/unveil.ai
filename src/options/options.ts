/** unveil.ai options page — stores the user's Google Gemini API key locally. */
import "./options.css";
import { getApiKey, setApiKey, clearApiKey } from "../shared/storage";

const input = document.getElementById("api-key") as HTMLInputElement;
const toggleBtn = document.getElementById("toggle-visibility") as HTMLButtonElement;
const saveBtn = document.getElementById("save") as HTMLButtonElement;
const clearBtn = document.getElementById("clear") as HTMLButtonElement;
const status = document.getElementById("status") as HTMLParagraphElement;

function showStatus(message: string, isError = false) {
  status.textContent = message;
  status.classList.toggle("error", isError);
}

async function init() {
  const key = await getApiKey();
  if (key) {
    input.value = key;
    showStatus("A key is saved on this device.");
  }
}

toggleBtn.addEventListener("click", () => {
  const hidden = input.type === "password";
  input.type = hidden ? "text" : "password";
  toggleBtn.textContent = hidden ? "Hide" : "Show";
});

saveBtn.addEventListener("click", async () => {
  const key = input.value.trim();
  if (!key) {
    showStatus("Enter a key first.", true);
    return;
  }
  if (!key.startsWith("AIza")) {
    showStatus('That doesn’t look like a Gemini key (expected "AIza…").', true);
    return;
  }
  await setApiKey(key);
  showStatus("Saved. unveil.ai can now analyze documents.");
});

clearBtn.addEventListener("click", async () => {
  await clearApiKey();
  input.value = "";
  showStatus("Key removed from this device.");
});

init();
