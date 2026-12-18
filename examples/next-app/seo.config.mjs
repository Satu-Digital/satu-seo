// @ts-check
/** @type {import("@satu-seo/rules").SatuSeoConfig} */
export default {
  extends: "recommended",
  baseUrl: "https://kopi-satu.example",
  rules: {
    // Indonesian titles run a little longer; allow up to 65 characters.
    "title-length": ["warn", { min: 30, max: 65 }],
  },
};
