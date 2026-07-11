import { defineConfig } from "vite";
import { crx } from "@crxjs/vite-plugin";
import manifest from "./manifest.config";

export default defineConfig({
  plugins: [crx({ manifest })],
  build: {
    // Extension bundles are loaded locally; readable output helps reviewers.
    minify: false,
    sourcemap: false,
  },
});
