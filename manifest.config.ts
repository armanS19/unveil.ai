import { defineManifest } from "@crxjs/vite-plugin";

export default defineManifest({
  manifest_version: 3,
  name: "unveil.ai",
  version: "0.1.0",
  description:
    "Reveals the genuinely concerning clauses in Terms of Service and Privacy Policy pages before you click \"I agree\".",
  icons: {
    "16": "public/icons/icon16.png",
    "32": "public/icons/icon32.png",
    "48": "public/icons/icon48.png",
    "128": "public/icons/icon128.png",
  },
  permissions: ["storage"],
  host_permissions: ["https://generativelanguage.googleapis.com/*"],
  background: {
    service_worker: "src/background/index.ts",
    type: "module",
  },
  content_scripts: [
    {
      matches: ["http://*/*", "https://*/*"],
      js: ["src/content/index.ts"],
      run_at: "document_idle",
    },
  ],
  action: {
    default_popup: "src/popup/index.html",
    default_icon: {
      "16": "public/icons/icon16.png",
      "32": "public/icons/icon32.png",
    },
  },
  options_page: "src/options/index.html",
});
