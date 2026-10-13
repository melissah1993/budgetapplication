import { defineConfig } from "vitest/config";
import path from "path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    globals: false,
    // Primer's published bundle imports .css files, which Node cannot load.
    // Inlining it lets Vite handle those imports so components can be
    // rendered to markup in tests.
    server: { deps: { inline: ["@primer/react"] } },
  },
  // tsconfig leaves JSX to Next ("preserve"); tests need it compiled.
  esbuild: { jsx: "automatic" },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
