import { cleanText, stripTags } from "./escape.js";
import type { JsonLdDocument, OrganizationInput, PageSeo, PersonInput, ResolvedImage, ResolvedSeo, SeoInput, SiteSeo } from "./types.js";
import { absoluteUrl, canonicalUrl, pageUrl, parseSiteUrl } from "./url.js";

type Node = Record<string, unknown>;

/** Removes keys whose value is `undefined`, an empty array, or an empty string. */
function compact<T extends Node>(node: T): T {
  for (const key of Object.keys(node)) {
    const value = node[key];
    if (value === undefined || value === "" || (Array.isArray(value) && value.length === 0)) delete node[key];
  }
  return node;
}

/** `id_ID` → `id-ID`, as schema.org `inLanguage` expects BCP 47. */
export function localeToLanguage(locale: string | undefined): string | undefined {
  return locale ? locale.replace(/_/g, "-") : undefined;
}

const SCHEMA_AVAILABILITY = new Set(["InStock", "OutOfStock", "PreOrder", "BackOrder", "Discontinued", "LimitedAvailability", "SoldOut", "OnlineOnly", "InStoreOnly"]);

function imageNode(id: string, image: ResolvedImage): Node {
  return compact({
    "@type": "ImageObject",
    "@id": id,
    url: image.url,
    contentUrl: image.url,
    width: image.width,
    height: image.height,
    caption: image.alt,
  });
}

function organizationNode(id: string, logoId: string, org: OrganizationInput, siteUrl: URL, siteRoot: string): Node {
  const logo = org.logo
    ? imageNode(logoId, {
        url: absoluteUrl(siteUrl, typeof org.logo === "string" ? org.logo : org.logo.url),
        ...(typeof org.logo === "string" ? {} : { width: org.logo.width, height: org.logo.height }),
        alt: cleanText(org.name),
      })
    : undefined;
  return compact({
    "@type": org.type ?? "Organization",
    "@id": id,
    name: cleanText(org.name),
    url: org.url ? absoluteUrl(siteUrl, org.url) : siteRoot,
    logo,
    image: logo ? { "@id": logoId } : undefined,
    alternateName: org.alternateName,
    sameAs: org.sameAs,
    email: org.email,
    telephone: org.telephone,
    address: org.address ? compact({ "@type": "PostalAddress", ...org.address }) : undefined,
    openingHours: org.openingHours,
    priceRange: org.priceRange,
    geo: org.geo ? { "@type": "GeoCoordinates", latitude: org.geo.latitude, longitude: org.geo.longitude } : undefined,
    contactPoint: org.contactPoint?.map((cp) => compact({ "@type": "ContactPoint", ...cp })),
    parentOrganization: org.parentOrganization
      ? compact({
          "@type": "Organization",
          name: cleanText(org.parentOrganization.name),
          url: org.parentOrganization.url ? absoluteUrl(siteUrl, org.parentOrganization.url) : undefined,
        })
      : undefined,
  });
}

export interface JsonLdIds {
  organization: string;
  logo: string;
  website: string;
  webpage: string;
  primaryImage: string;
  breadcrumb: string;
  article: string;
  product: string;
}

/**
 * The `@id` of every node Satu SEO puts in the graph. Use it to link your own nodes
 * (passed in `page.jsonLd`) to the generated ones, for example a Service whose
 * `provider` is `{ "@id": ids.organization }`.
 */
export function jsonLdIds(site: SiteSeo, page: Pick<PageSeo, "path" | "canonical" | "pagination">): JsonLdIds {
  const siteUrl = parseSiteUrl(site.url);
  const trailingSlash = site.trailingSlash ?? false;
  const base = canonicalUrl(siteUrl, "/", { trailingSlash }).replace(/\/$/, "");
  const canonical = page.canonical
    ? canonicalUrl(siteUrl, page.canonical, { trailingSlash: "preserve", keepQuery: true })
    : canonicalUrl(siteUrl, page.path, { trailingSlash, keepQuery: Boolean(page.pagination) });
  return {
    organization: `${base}/#organization`,
    logo: `${base}/#logo`,
    website: `${base}/#website`,
    webpage: `${canonical}#webpage`,
    primaryImage: `${canonical}#primaryimage`,
    breadcrumb: `${canonical}#breadcrumb`,
    article: `${canonical}#article`,
    product: `${canonical}#product`,
  };
}

function personNode(person: string | PersonInput, siteUrl: URL): Node {
  if (typeof person === "string") return { "@type": "Person", name: cleanText(person) };
  return compact({
    "@type": "Person",
    name: cleanText(person.name),
    url: person.url ? absoluteUrl(siteUrl, person.url) : undefined,
    image: person.image ? absoluteUrl(siteUrl, typeof person.image === "string" ? person.image : person.image.url) : undefined,
    sameAs: person.sameAs,
  });
}

/**
 * Builds a linked schema.org `@graph`: Organization ← WebSite ← WebPage, plus
 * BreadcrumbList, Article, Product and FAQ nodes when the page has that data.
 * Nodes refer to each other by `@id`, so search engines see one connected entity graph.
 */
export function buildJsonLd(input: SeoInput, resolved: ResolvedSeo, siteUrl: URL): JsonLdDocument {
  const { site, page } = input;
  const siteRoot = canonicalUrl(siteUrl, "/", { trailingSlash: site.trailingSlash ?? false });
  const language = localeToLanguage(site.locale);
  const canonical = resolved.canonical;
  const ids = jsonLdIds(site, page);

  const graph: Node[] = [];
  const org = site.organization;
  if (org) graph.push(organizationNode(ids.organization, ids.logo, org, siteUrl, siteRoot));

  graph.push(
    compact({
      "@type": "WebSite",
      "@id": ids.website,
      url: siteRoot,
      name: cleanText(site.name),
      alternateName: site.alternateName,
      description: site.description ? cleanText(site.description) : undefined,
      publisher: org ? { "@id": ids.organization } : undefined,
      inLanguage: language,
    }),
  );

  const primaryImage = resolved.images[0];
  if (primaryImage) graph.push(imageNode(ids.primaryImage, primaryImage));

  const faq = page.faq ?? [];
  const pageType = page.webPageType ?? "WebPage";
  graph.push(
    compact({
      "@type": faq.length && pageType !== "FAQPage" ? [pageType, "FAQPage"] : pageType,
      "@id": ids.webpage,
      url: canonical,
      name: resolved.title,
      description: resolved.description,
      isPartOf: { "@id": ids.website },
      inLanguage: language,
      primaryImageOfPage: primaryImage ? { "@id": ids.primaryImage } : undefined,
      image: primaryImage ? { "@id": ids.primaryImage } : undefined,
      breadcrumb: page.breadcrumbs?.length ? { "@id": ids.breadcrumb } : undefined,
      datePublished: page.article?.publishedTime,
      dateModified: page.article?.modifiedTime ?? page.article?.publishedTime,
      mainEntity: faq.length
        ? faq.map((item) => ({
            "@type": "Question",
            name: cleanText(item.question),
            acceptedAnswer: { "@type": "Answer", text: item.answer.trim() },
          }))
        : undefined,
    }),
  );

  if (page.breadcrumbs?.length) {
    graph.push({
      "@type": "BreadcrumbList",
      "@id": ids.breadcrumb,
      itemListElement: page.breadcrumbs.map((crumb, index) => ({
        "@type": "ListItem",
        position: index + 1,
        name: cleanText(crumb.name),
        item: pageUrl(siteUrl, crumb.path, site.trailingSlash ?? false),
      })),
    });
  }

  if (page.article) {
    const article = page.article;
    const authors = (article.authors ?? []).map((a) => personNode(a, siteUrl));
    graph.push(
      compact({
        "@type": article.schemaType ?? "Article",
        "@id": ids.article,
        isPartOf: { "@id": ids.webpage },
        mainEntityOfPage: { "@id": ids.webpage },
        headline: resolved.openGraph.title,
        description: resolved.description,
        datePublished: article.publishedTime,
        dateModified: article.modifiedTime ?? article.publishedTime,
        author: authors.length ? authors : org ? { "@id": ids.organization } : undefined,
        publisher: org ? { "@id": ids.organization } : undefined,
        image: primaryImage ? { "@id": ids.primaryImage } : undefined,
        articleSection: article.section,
        keywords: article.tags,
        inLanguage: language,
      }),
    );
  }

  if (page.product) {
    const product = page.product;
    const productImages = (product.images ?? []).map((img) => absoluteUrl(siteUrl, typeof img === "string" ? img : img.url));
    const offers = product.offers;
    graph.push(
      compact({
        "@type": "Product",
        "@id": ids.product,
        mainEntityOfPage: { "@id": ids.webpage },
        name: cleanText(product.name ?? resolved.openGraph.title),
        description: product.description ? cleanText(stripTags(product.description)) : resolved.description,
        sku: product.sku,
        brand: product.brand ? { "@type": "Brand", name: cleanText(product.brand) } : undefined,
        image: productImages.length ? productImages : primaryImage ? [primaryImage.url] : undefined,
        offers: offers
          ? compact({
              "@type": "Offer",
              price: String(offers.price),
              priceCurrency: offers.priceCurrency,
              availability: offers.availability
                ? SCHEMA_AVAILABILITY.has(offers.availability)
                  ? `https://schema.org/${offers.availability}`
                  : offers.availability
                : undefined,
              url: offers.url ? absoluteUrl(siteUrl, offers.url) : canonical,
            })
          : undefined,
        aggregateRating: product.aggregateRating
          ? compact({ "@type": "AggregateRating", ...product.aggregateRating })
          : undefined,
      }),
    );
  }

  for (const extra of page.jsonLd ?? []) graph.push(extra);

  return { "@context": "https://schema.org", "@graph": graph };
}
