// Regenerates the `expected` part of every golden fixture from the current build of @satu-seo/core.
// Review the diff carefully: fixtures are the contract every adapter and port must match.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveSeo, toHtml } from "../packages/core/dist/index.js";

const dir = fileURLToPath(new URL("../spec/fixtures/", import.meta.url));

for (const file of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
  const path = join(dir, file);
  const fixture = JSON.parse(readFileSync(path, "utf8"));
  const seo = resolveSeo(fixture.input);
  fixture.expected = { html: toHtml(seo).split("\n"), jsonLd: seo.jsonLd };
  writeFileSync(path, JSON.stringify(fixture, null, 2) + "\n");
  console.log(`updated ${file}`);
}
