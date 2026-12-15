import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  globalIgnores([".next/**", "out/**", "next-env.d.ts"]),
  {
    rules: {
      "no-restricted-imports": ["error", {
        paths: [{ name: "@kreta-docs/real", message: "A valódi fiók modulja nem kerülhet a webhelybe." }],
        patterns: [{ group: ["@kreta-docs/real/*", "**/packages/real/**"], message: "A valódi fiók modulja nem kerülhet a webhelybe." }],
      }],
    },
  },
]);

export default eslintConfig;
