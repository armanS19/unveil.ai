import { defineConfig } from "vitest/config";

// Separate from vite.config.ts so unit tests don't run the extension bundler.
export default defineConfig({
  test: {
    // jsdom is slow to start, so only files that touch the DOM opt in, with
    // an "@vitest-environment jsdom" comment.
    environment: "node",
    environmentOptions: { jsdom: { url: "https://example.com/terms" } },
    include: ["tests/unit/**/*.test.ts"],
    restoreMocks: true,
    unstubGlobals: true,
  },
});
