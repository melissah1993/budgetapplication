import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

const compat = new FlatCompat({
  baseDirectory: __dirname,
});

const eslintConfig = [
  { ignores: [".next/**", "next-env.d.ts", "supabase/.temp/**"] },
  ...compat.extends("next/core-web-vitals", "next/typescript", "prettier"),
  {
    rules: {
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_" },
      ],
    },
  },
  // Logs go through src/lib/logger.ts, which redacts by default
  // (rules.md Security #7, #17).
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/lib/logger.ts"],
    rules: { "no-console": "error" },
  },
  // Money is parsed from text into integer cents, never through a float
  // (rules.md General #1; src/lib/money/parse.ts).
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-globals": [
        "error",
        {
          name: "parseFloat",
          message:
            "Parse money with parseStatementAmount or parseDollarsToCents (src/lib/money/parse.ts).",
        },
      ],
      "no-restricted-properties": [
        "error",
        {
          object: "Number",
          property: "parseFloat",
          message:
            "Parse money with parseStatementAmount or parseDollarsToCents (src/lib/money/parse.ts).",
        },
      ],
    },
  },
  // Schemas get zod from the wrapper so its value-free error map applies.
  {
    files: ["src/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "zod",
              message:
                'Import { z } from "@/lib/validation/zod" so validation messages never repeat input values.',
            },
          ],
        },
      ],
    },
  },
];

export default eslintConfig;
