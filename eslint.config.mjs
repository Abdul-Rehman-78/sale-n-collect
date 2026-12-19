import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  {
    rules: {
      // Legitimate hydration, localStorage, and prop-sync patterns across the ERP shell.
      "react-hooks/set-state-in-effect": "off",
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    // Agent skill scripts (CommonJS validators, not app source).
    ".agents/**",
    // PDF showcase capture app (loose fixtures for screenshots).
    "output/**",
    // Local Remotion video bundles (gitignored build output, not app source).
    "video/**",
  ]),
]);

export default eslintConfig;
