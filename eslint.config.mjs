import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

/**
 * Flat config, used directly rather than through FlatCompat.
 *
 * Next 16 removed `next lint` and `@next/eslint-plugin-next` now ships flat
 * config natively, so the compat shim is both unnecessary and broken here — it
 * throws on a circular reference in the plugin's config object.
 */
const config = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    ignores: [
      ".next/**",
      // Where the e2e suite's own dev server builds, kept out of `.next` so a
      // production build cannot clear it mid-run.
      ".next-e2e/**",
      // Same idea for a throwaway server used to check a change by hand.
      ".next-verify/**",
      "node_modules/**",
      "data/**",
      "db/migrations/**",
      "playwright-report/**",
      "test-results/**",
    ],
  },
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
];

export default config;
