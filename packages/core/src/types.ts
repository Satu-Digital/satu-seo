/**
 * Input model for Satu SEO. Mirrors `spec/schema/seo-input.schema.json`,
 * which is the language-neutral contract every adapter and port follows.
 */

/** An image given as a URL string or with its details. */
export type ImageInput = string | ImageObject;

export interface ImageObject {
  /** Absolute URL, or a path resolved against `SiteSeo.url`. */
  url: string;
  width?: number;
  height?: number;
  alt?: string;
  /** MIME type, for example `image/png`. */
  type?: string;
}

export interface PersonInput {
  name: string;
  url?: string;
  image?: ImageInput;
  sameAs?: string[];
}

export interface PostalAddress {
  streetAddress?: string;
  addressLocality?: string;
  addressRegion?: string;
  postalCode?: string;
  /** ISO 3166-1 alpha-2, for example `ID`. */
  addressCountry?: string;
}

export interface ContactPointInput {
  /** For example `customer service` or `sales`. */
  contactType: string;
  telephone?: string;
  email?: string;
  /** ISO 3166-1 alpha-2 country codes, for example `ID`. */
  areaServed?: string | string[];
  availableLanguage?: string[];
}

export interface OrganizationInput {
  /** Defaults to `Organization`. Use `LocalBusiness` or a subtype for a physical business. */
  type?: "Organization" | "LocalBusiness" | (string & {});
  name: string;
  /** Other names people search for, for example abbreviations or old brand names. */
  alternateName?: string[];
  url?: string;
  logo?: ImageInput;
  sameAs?: string[];
  email?: string;
  telephone?: string;
  address?: PostalAddress;
  /** LocalBusiness only, for example `["Mo-Fr 09:00-17:00"]`. */
  openingHours?: string[];
  priceRange?: string;
  geo?: { latitude: number; longitude: number };
  contactPoint?: ContactPointInput[];
  /** The organization this one belongs to, for example a holding company. */
  parentOrganization?: { name: string; url?: string };
}

/** Robots directives. `undefined` means "not set"; unset values are not output. */
export interface RobotsDirectives {
  index?: boolean;
  follow?: boolean;
  noarchive?: boolean;
  nosnippet?: boolean;
  noimageindex?: boolean;
  /** -1 means no limit. */
  maxSnippet?: number;
  maxImagePreview?: "none" | "standard" | "large";
  /** -1 means no limit. */
  maxVideoPreview?: number;
}

export interface AlternateLink {
  /** BCP 47 language tag such as `id`, `en-US`, or `x-default`. */
  hreflang: string;
  href: string;
}

export interface BreadcrumbItem {
  name: string;
  /** Absolute URL or a path. */
  path: string;
}

export interface FaqItem {
  question: string;
  /** Plain text or simple HTML. */
  answer: string;
}

export interface ArticleInput {
  /** ISO 8601 date or date-time. */
  publishedTime?: string;
  modifiedTime?: string;
  authors?: Array<string | PersonInput>;
  section?: string;
  tags?: string[];
  /** Defaults to `Article`. `BlogPosting` and `NewsArticle` are common alternatives. */
  schemaType?: "Article" | "BlogPosting" | "NewsArticle" | (string & {});
}

export interface ProductInput {
  name?: string;
  description?: string;
  sku?: string;
  brand?: string;
  images?: ImageInput[];
  offers?: {
    price: number | string;
    /** ISO 4217, for example `IDR`. */
    priceCurrency: string;
    availability?: "InStock" | "OutOfStock" | "PreOrder" | "BackOrder" | "Discontinued" | (string & {});
    url?: string;
  };
  aggregateRating?: { ratingValue: number; reviewCount: number; bestRating?: number };
}

export type PageType = "website" | "article" | "product" | "profile";

/** Settings that apply to every page of one site. */
export interface SiteSeo {
  name: string;
  /** The site's public origin, with an optional base path: `https://example.com` or `https://example.com/blog`. */
  url: string;
  /** Applied to page titles. `%title%` is the page title, `%site%` the site name. Default `%title% | %site%`. */
  titleTemplate?: string;
  /** Other names of the site, used by Google for the site name in results. */
  alternateName?: string[];
  /** Title for the home page and for pages without a title. Defaults to `name`. */
  defaultTitle?: string;
  description?: string;
  /** Open Graph locale, for example `id_ID`. */
  locale?: string;
  /** Default image for Open Graph, Twitter and schema when a page has none. */
  defaultImage?: ImageInput;
  twitter?: { site?: string; creator?: string };
  organization?: OrganizationInput;
  /** Default robots directives for every page. */
  robots?: RobotsDirectives;
  /** `true` adds a trailing slash to canonical paths, `false` removes it (default), `"preserve"` keeps what was given. */
  trailingSlash?: boolean | "preserve";
  /** Facebook App ID, optional. */
  facebookAppId?: string;
}

/** Settings for one page. Everything is optional except `path`. */
export interface PageSeo {
  /** The page path, for example `/blog/hello`. Query strings and fragments are dropped. */
  path: string;
  title?: string;
  /** Set `false` to use `title` exactly, without the site template. */
  titleTemplate?: string | false;
  description?: string;
  /** Override the canonical URL. Absolute URL or path. */
  canonical?: string;
  robots?: RobotsDirectives;
  /** Defaults to `website`, or `article` when `article` is given. */
  type?: PageType;
  /**
   * schema.org type of the WebPage node: `ContactPage`, `AboutPage`, `CollectionPage`, `ItemPage`, ...
   * Defaults to `WebPage`. Pages with `faq` also get `FAQPage`.
   */
  webPageType?: string;
  /** One image or several. The first one is used for Twitter. */
  image?: ImageInput | ImageInput[];
  alternates?: AlternateLink[];
  article?: ArticleInput;
  product?: ProductInput;
  breadcrumbs?: BreadcrumbItem[];
  faq?: FaqItem[];
  pagination?: { prev?: string; next?: string };
  /** Extra JSON-LD nodes added to the `@graph` as they are. */
  jsonLd?: Array<Record<string, unknown>>;
}

/** Page content, used only for fallbacks such as a description from the first paragraph. */
export interface ContentInput {
  /** Plain text of the page's main content. */
  text?: string;
  /** A ready-made excerpt. Preferred over `text`. */
  excerpt?: string;
}

export interface SeoInput {
  site: SiteSeo;
  page: PageSeo;
  content?: ContentInput;
}

/** A fully resolved image: absolute URL and every known detail. */
export interface ResolvedImage {
  url: string;
  width?: number;
  height?: number;
  alt?: string;
  type?: string;
}

/** The output of `resolveSeo`: everything filled in, normalized and ready to render. */
export interface ResolvedSeo {
  title: string;
  description?: string;
  canonical: string;
  robots: RobotsDirectives;
  /** The robots directives as a meta content string, or `undefined` when nothing is set. */
  robotsContent?: string;
  type: PageType;
  locale?: string;
  images: ResolvedImage[];
  openGraph: {
    type: PageType;
    title: string;
    description?: string;
    url: string;
    siteName: string;
    locale?: string;
    images: ResolvedImage[];
  };
  twitter: {
    card: "summary" | "summary_large_image";
    site?: string;
    creator?: string;
    title: string;
    description?: string;
    image?: ResolvedImage;
  };
  alternates: AlternateLink[];
  pagination: { prev?: string; next?: string };
  article?: ArticleInput;
  facebookAppId?: string;
  /** The JSON-LD `@graph` document. */
  jsonLd: JsonLdDocument;
}

export interface JsonLdDocument {
  "@context": "https://schema.org";
  "@graph": Array<Record<string, unknown>>;
}

/** A framework-neutral head element. Adapters map these to their own format. */
export type HeadTag =
  | { tag: "title"; children: string }
  | { tag: "meta"; attrs: Record<string, string> }
  | { tag: "link"; attrs: Record<string, string> }
  | { tag: "script"; attrs: Record<string, string>; children: string };
