import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    setupFiles: ["./tests/setup.ts"],
    // Serialize test files so Postgres integration suites asserting exact table row counts
    // (api.test.ts, smoke.test.ts, ideas.test.ts) never race against each other in CI.
    fileParallelism: false,
  },
});
