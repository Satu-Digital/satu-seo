import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";
import { describe, expect, it } from "vitest";
import { resolveSeo, toHtml, type SeoInput } from "@satu-seo/core";

/**
 * Golden fixtures in spec/fixtures are the contract shared by every adapter and port.
 * Each one must (1) be valid against the JSON Schema and (2) produce exactly the recorded output.
 * After an intended change, run `npm run fixtures:update` and review the diff.
 */
const specDir = fileURLToPath(new URL("../../../spec/", import.meta.url));
const schema = JSON.parse(readFileSync(`${specDir}schema/seo-input.schema.json`, "utf8"));
const validate = new Ajv2020({ allErrors: true, strict: true }).compile(schema);

interface Fixture {
  name: string;
  description: string;
  input: SeoInput;
  expected: { html: string[]; jsonLd: unknown };
}

const fixtures: Fixture[] = readdirSync(`${specDir}fixtures`)
  .filter((f) => f.endsWith(".json"))
  .sort()
  .map((f) => JSON.parse(readFileSync(`${specDir}fixtures/${f}`, "utf8")));

describe("golden fixtures", () => {
  it("has fixtures", () => expect(fixtures.length).toBeGreaterThanOrEqual(10));

  for (const fixture of fixtures) {
    describe(fixture.name, () => {
      it("input is valid against the schema", () => {
        const ok = validate(fixture.input);
        expect(ok, JSON.stringify(validate.errors, null, 2)).toBe(true);
      });

      it("produces the recorded output", () => {
        const seo = resolveSeo(fixture.input);
        expect(toHtml(seo).split("\n")).toEqual(fixture.expected.html);
        expect(seo.jsonLd).toEqual(fixture.expected.jsonLd);
      });
    });
  }
});
