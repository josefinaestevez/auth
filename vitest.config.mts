import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    // `npm run test:coverage`; CI fails below the thresholds. They apply to each file, so a
    // well-tested file can't hide an untested branch in a security helper.
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      // Re-exports only.
      exclude: ["src/react.ts"],
      reporter: ["text", "html"],
      thresholds: {
        perFile: true,
        lines: 95,
        statements: 95,
        functions: 95,
        branches: 90,
      },
    },
  },
});
