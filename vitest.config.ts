import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const src = (pkg: string) => fileURLToPath(new URL(`./packages/${pkg}/src/index.ts`, import.meta.url));

export default defineConfig({
  resolve: {
    // Tests run against source, so no build is needed first.
    alias: {
      "@satu-seo/core": src("core"),
      "@satu-seo/rules": src("rules"),
      "@satu-seo/next": src("next"),
    },
  },
  test: {
    include: ["packages/*/test/**/*.test.ts"],
  },
});
