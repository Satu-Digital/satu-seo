# Satu SEO specification

This folder is the language-neutral contract of Satu SEO. Any implementation (the TypeScript core, a PHP/Laravel port, a Go or Python port) must:

1. Accept input that is valid against [`schema/seo-input.schema.json`](schema/seo-input.schema.json).
2. For every file in [`fixtures/`](fixtures), turn `input` into exactly the lines in `expected.html` and the object in `expected.jsonLd`.

## Fixture format

```json
{
  "name": "004-article",
  "description": "What this case covers",
  "input": { "site": { ... }, "page": { ... }, "content": { ... } },
  "expected": {
    "html": ["<title>...</title>", "<meta ...>", "..."],
    "jsonLd": { "@context": "https://schema.org", "@graph": [ ... ] }
  }
}
```

`expected.html` is one array item per head element, in output order. Attribute order and escaping must match exactly.

## Changing the contract

1. Change the TypeScript core.
2. Run `npm run fixtures:update` to regenerate `expected`.
3. Review the diff line by line. Fixture changes are breaking changes for every port.
4. Add a fixture for any new behaviour.

Inputs are hand-written; `expected` is generated, then reviewed.
