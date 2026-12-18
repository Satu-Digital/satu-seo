import { describe, expect, it } from "vitest";
import { jsonLdIds, resolveSeo, type SiteSeo } from "@satu-seo/core";

const site: SiteSeo = {
  name: "Satu Digital",
  url: "https://satu.example",
  locale: "id_ID",
  organization: { name: "Satu Digital", logo: { url: "/logo.png", width: 512, height: 512 } },
};

const byType = (graph: Array<Record<string, unknown>>, type: string) =>
  graph.find((n) => n["@type"] === type || (Array.isArray(n["@type"]) && (n["@type"] as string[]).includes(type)));

describe("JSON-LD graph", () => {
  it("links Organization ← WebSite ← WebPage by @id", () => {
    const graph = resolveSeo({ site, page: { path: "/about", title: "About" } }).jsonLd["@graph"];
    const org = byType(graph, "Organization")!;
    const website = byType(graph, "WebSite")!;
    const webpage = byType(graph, "WebPage")!;
    expect(org["@id"]).toBe("https://satu.example/#organization");
    expect(website.publisher).toEqual({ "@id": org["@id"] });
    expect(webpage.isPartOf).toEqual({ "@id": website["@id"] });
    expect(webpage["@id"]).toBe("https://satu.example/about#webpage");
    expect(webpage.inLanguage).toBe("id-ID");
  });

  it("every @id reference points to a node in the graph", () => {
    const graph = resolveSeo({
      site: { ...site, defaultImage: "/og.png" },
      page: {
        path: "/blog/a",
        title: "A",
        article: { publishedTime: "2026-12-01", authors: ["Rina"] },
        breadcrumbs: [
          { name: "Home", path: "/" },
          { name: "Blog", path: "/blog" },
        ],
        faq: [{ question: "Q?", answer: "A." }],
      },
    }).jsonLd["@graph"];
    // A node is defined by any object with an @id plus other properties (nested nodes count);
    // a reference is an object holding only an @id.
    const ids = new Set<string>();
    const refs: string[] = [];
    const walk = (value: unknown) => {
      if (Array.isArray(value)) value.forEach(walk);
      else if (value && typeof value === "object") {
        const obj = value as Record<string, unknown>;
        if (typeof obj["@id"] === "string") (Object.keys(obj).length === 1 ? refs.push(obj["@id"]) : ids.add(obj["@id"]));
        Object.values(obj).forEach(walk);
      }
    };
    graph.forEach(walk);
    expect(refs.length).toBeGreaterThan(5);
    for (const ref of refs) expect(ids.has(ref), `dangling reference ${ref}`).toBe(true);
  });

  it("builds Article with authors, dates and publisher", () => {
    const graph = resolveSeo({
      site,
      page: { path: "/blog/a", title: "A", article: { publishedTime: "2026-12-01", tags: ["seo"], schemaType: "BlogPosting" } },
    }).jsonLd["@graph"];
    const article = byType(graph, "BlogPosting")!;
    expect(article.headline).toBe("A");
    expect(article.dateModified).toBe("2026-12-01");
    expect(article.author).toEqual({ "@id": "https://satu.example/#organization" });
    expect(article.keywords).toEqual(["seo"]);
  });

  it("builds FAQ as a WebPage + FAQPage with questions", () => {
    const graph = resolveSeo({ site, page: { path: "/faq", faq: [{ question: "Apa itu SEO?", answer: "Optimasi mesin pencari." }] } })
      .jsonLd["@graph"];
    const page = byType(graph, "FAQPage")!;
    expect(page["@type"]).toEqual(["WebPage", "FAQPage"]);
    expect(page.mainEntity).toEqual([
      { "@type": "Question", name: "Apa itu SEO?", acceptedAnswer: { "@type": "Answer", text: "Optimasi mesin pencari." } },
    ]);
  });

  it("builds Product with offer availability as a schema.org URL", () => {
    const graph = resolveSeo({
      site,
      page: {
        path: "/p/1",
        title: "Kopi",
        product: { brand: "Satu", offers: { price: 25000, priceCurrency: "IDR", availability: "InStock" } },
      },
    }).jsonLd["@graph"];
    const product = byType(graph, "Product")!;
    expect(product.offers).toEqual({
      "@type": "Offer",
      price: "25000",
      priceCurrency: "IDR",
      availability: "https://schema.org/InStock",
      url: "https://satu.example/p/1",
    });
    expect(product.brand).toEqual({ "@type": "Brand", name: "Satu" });
  });

  it("supports LocalBusiness with address and geo", () => {
    const graph = resolveSeo({
      site: {
        ...site,
        organization: {
          type: "LocalBusiness",
          name: "Kedai",
          address: { addressLocality: "Bandung", addressCountry: "ID" },
          geo: { latitude: -6.9, longitude: 107.6 },
        },
      },
      page: { path: "/" },
    }).jsonLd["@graph"];
    const biz = byType(graph, "LocalBusiness")!;
    expect(biz.address).toEqual({ "@type": "PostalAddress", addressLocality: "Bandung", addressCountry: "ID" });
    expect(biz.geo).toEqual({ "@type": "GeoCoordinates", latitude: -6.9, longitude: 107.6 });
  });

  it("appends custom nodes", () => {
    const graph = resolveSeo({ site, page: { path: "/", jsonLd: [{ "@type": "Event", name: "Launch" }] } }).jsonLd["@graph"];
    expect(byType(graph, "Event")).toEqual({ "@type": "Event", name: "Launch" });
  });
});

describe("JSON-LD: organization details, page types and ids", () => {
  it("adds alternate names, contact points and a parent organization", () => {
    const graph = resolveSeo({
      site: {
        ...site,
        alternateName: ["SATU"],
        organization: {
          name: "Satu Digital",
          alternateName: ["SATU", "Duluin Satu"],
          contactPoint: [{ contactType: "customer service", telephone: "+62-22-000000" }],
          parentOrganization: { name: "Duluin", url: "https://duluin.example" },
        },
      },
      page: { path: "/" },
    }).jsonLd["@graph"];
    const org = byType(graph, "Organization")!;
    expect(org.alternateName).toEqual(["SATU", "Duluin Satu"]);
    expect(org.contactPoint).toEqual([{ "@type": "ContactPoint", contactType: "customer service", telephone: "+62-22-000000" }]);
    expect(org.parentOrganization).toEqual({ "@type": "Organization", name: "Duluin", url: "https://duluin.example/" });
    expect(byType(graph, "WebSite")!.alternateName).toEqual(["SATU"]);
  });

  it("sets the WebPage type, keeping FAQPage when there is an FAQ", () => {
    const contact = resolveSeo({ site, page: { path: "/contact", webPageType: "ContactPage" } }).jsonLd["@graph"];
    expect(byType(contact, "ContactPage")!["@type"]).toBe("ContactPage");
    const withFaq = resolveSeo({ site, page: { path: "/c", webPageType: "ContactPage", faq: [{ question: "Q", answer: "A" }] } }).jsonLd["@graph"];
    expect(byType(withFaq, "ContactPage")!["@type"]).toEqual(["ContactPage", "FAQPage"]);
  });

  it("jsonLdIds matches the ids in the generated graph", () => {
    const page = { path: "/services/web?ref=x" };
    const ids = jsonLdIds(site, page);
    const graph = resolveSeo({ site, page: { ...page, jsonLd: [{ "@type": "Service", provider: { "@id": ids.organization } }] } }).jsonLd["@graph"];
    expect(byType(graph, "Organization")!["@id"]).toBe(ids.organization);
    expect(byType(graph, "WebPage")!["@id"]).toBe(ids.webpage);
    expect(ids.webpage).toBe("https://satu.example/services/web#webpage");
  });
});
