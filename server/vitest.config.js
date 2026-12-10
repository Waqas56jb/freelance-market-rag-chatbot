import { defineConfig } from "vitest/config";

/* API and database tests share one real database, so files run one after another. */
export default defineConfig({
  test: {
    include: ["tests/**/*.test.js"],
    env: { NODE_ENV: "test", ENABLE_SCHEDULER: "false", CRON_SECRET: "test-only-cron-secret-0123456789" },
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 180_000,
    reporters: ["default", ["json", { outputFile: "../tests/reports/vitest-results.json" }]],
  },
});
