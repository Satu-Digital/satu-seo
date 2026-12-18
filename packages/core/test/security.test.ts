import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { escapeHtml, resolveSeo, serializeJsonLd, toHtml } from "@satu-seo/core";

const site = { name: "Site", url: "https://site.example" };

describe("escaping (property-based)", () => {
  it("serializeJsonLd never contains `<`, `>` or `&` and round-trips", () => {
    fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        const out = serializeJsonLd(value);
        expect(out).not.toMatch(/[<>&\u2028\u2029]/);
        expect(JSON.parse(out)).toEqual(JSON.parse(JSON.stringify(value)));
      }),
    );
  });

  it("escapeHtml output never contains raw markup characters", () => {
    fc.assert(
      fc.property(fc.string(), (value) => {
        expect(escapeHtml(value)).not.toMatch(/[<>"']/);
      }),
    );
  });

  it("user text can never break out of the head markup", () => {
    fc.assert(
      fc.property(fc.string(), fc.string(), fc.string(), (title, description, question) => {
        const html = toHtml(
          resolveSeo({
            site,
            page: {
              path: "/p",
              title: `${title}</title><script>x()</script>`,
              description: `${description}"><script>x()</script>`,
              faq: [{ question: `${question}</script><script>x()</script>`, answer: "<b>a</b>" }],
            },
          }),
        );
        // Exactly one opening script element: the JSON-LD one.
        expect(html.match(/<script/g)).toHaveLength(1);
        expect(html.match(/<\/script>/g)).toHaveLength(1);
        expect(html.match(/<\/title>/g)).toHaveLength(1);
        expect(html).not.toContain("<!--");
      }),
      { numRuns: 200 },
    );
  });
});
