import { resolve } from "node:path";
import { availableParallelism } from "node:os";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig(({ command }) => ({
  base: "./",
  define:
    command === "build"
      ? {
          "process.env.NODE_ENV": JSON.stringify("production"),
        }
      : undefined,
  plugins: [react()],
  build: {
    assetsInlineLimit: 0,
    emptyOutDir: true,
    manifest: true,
    outDir: resolve(import.meta.dirname, "dist"),
    rollupOptions: {
      input: resolve(import.meta.dirname, "main.tsx"),
      output: {
        assetFileNames: "[name]-[hash][extname]",
        chunkFileNames: "[name]-[hash].js",
        entryFileNames: "client-[hash].js",
      },
    },
  },
  test: {
    maxWorkers:
      process.env.CI === "true" ? Math.min(4, availableParallelism()) : 2,
    setupFiles: [resolve(import.meta.dirname, "test/connectFetch.ts")],
    testTimeout: 10_000,
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          include: ["test/**/*.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "dom",
          environment: "jsdom",
          testTimeout: 20_000,
          include: ["test/**/*.test.tsx"],
        },
      },
    ],
  },
}));
