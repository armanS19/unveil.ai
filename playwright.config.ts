import { defineConfig } from "@playwright/test";

// Each test starts its own browser with the built extension: run
// `npm run build` first, and `npx playwright install chromium` once.
export default defineConfig({
  testDir: "tests/e2e",
  // Tests in a worker share one browser, so extra workers mostly cost memory.
  // On a machine with plenty to spare: npm run test:e2e -- --workers=3 --fully-parallel
  workers: 1,
  timeout: 45_000,
  expect: { timeout: 8_000 },
  reporter: "list",
});
