import { defineConfig } from "vite";

export default defineConfig({
  build: {
    emptyOutDir: false,
    minify: "esbuild",
    lib: {
      entry: "src/widget/index.ts",
      formats: ["iife"],
      name: "BugCueWidget",
      fileName: () => "widget.js",
    },
    rollupOptions: {
      output: { inlineDynamicImports: true },
    },
  },
});
