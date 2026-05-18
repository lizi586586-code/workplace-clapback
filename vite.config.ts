import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import path from "path";
import { copyFileSync, mkdirSync, existsSync } from "node:fs";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "copy-extension-files",
      writeBundle() {
        const dist = path.resolve("dist");
        if (!existsSync(dist)) mkdirSync(dist, { recursive: true });
        if (!existsSync(path.join(dist, "icons"))) mkdirSync(path.join(dist, "icons"), { recursive: true });
        copyFileSync(path.resolve("manifest.json"), path.join(dist, "manifest.json"));
        ["icon16.png", "icon48.png", "icon128.png"].forEach((icon) => {
          const src = path.join("public", "icons", icon);
          if (existsSync(src)) copyFileSync(src, path.join(dist, "icons", icon));
        });
      },
    },
  ],
  build: {
    outDir: "dist",
    rollupOptions: {
      input: { content: path.resolve("src/content.tsx") },
      output: { entryFileNames: "[name].js", chunkFileNames: "assets/[name]-[hash].js", assetFileNames: "assets/[name]-[hash][extname]" },
    },
  },
});
