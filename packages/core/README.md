# @satu-seo/core

Part of [Satu SEO](https://github.com/Satu-Digital/satu-seo), the open-source SEO toolkit for every web stack. See the main README for usage.

Framework-neutral SEO engine: meta tags, JSON-LD graph, sitemaps, robots.txt and llms.txt. Zero dependencies.

It also reads robots.txt: `isAllowedByRobots(robotsTxt, url, userAgent)` follows RFC 9309 (the standard Google uses) and returns the rule that decided.

```ts
import { isAllowedByRobots } from "@satu-seo/core";

isAllowedByRobots("User-agent: *\nDisallow: /admin/", "https://example.com/admin/users", "Googlebot");
// { allowed: false, group: "*", rule: { type: "disallow", path: "/admin/" } }
```
