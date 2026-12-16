/* Builds the embeddable widget: one file, server/public/widget.js, plus its fonts in server/public/widget-fonts.
   Uses Preact (same API as React) to keep the file small. Run: npm run build:widget */
import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

/* WIDGET_OUT: another folder, for the copy hosted at the old Vercel address (deploy/vercel-api). */
const OUT = process.env.WIDGET_OUT ? path.resolve(process.env.WIDGET_OUT) : path.resolve(__dirname, "../server/public");
const FONT_FILES = [
  "@fontsource/bitter/files/bitter-latin-700-normal.woff2",
  "@fontsource/work-sans/files/work-sans-latin-400-normal.woff2",
  "@fontsource/work-sans/files/work-sans-latin-500-normal.woff2",
  "@fontsource/work-sans/files/work-sans-latin-600-normal.woff2",
];

const copyFonts = {
  name: "afm-copy-fonts",
  closeBundle() {
    const dir = path.join(OUT, "widget-fonts");
    fs.mkdirSync(dir, { recursive: true });
    for (const file of FONT_FILES) fs.copyFileSync(path.resolve(__dirname, "node_modules", file), path.join(dir, path.basename(file)));
  },
};

export default defineConfig({
  plugins: [react(), copyFonts],
  resolve: {
    alias: [
      { find: /^react-dom\/client$/, replacement: "preact/compat/client" },
      { find: /^react-dom$/, replacement: "preact/compat" },
      { find: /^react\/jsx-runtime$/, replacement: "preact/jsx-runtime" },
      { find: /^react\/jsx-dev-runtime$/, replacement: "preact/jsx-dev-runtime" },
      { find: /^react$/, replacement: "preact/compat" },
    ],
  },
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: OUT,
    emptyOutDir: false,
    copyPublicDir: false,
    target: "es2019",
    lib: {
      entry: path.resolve(__dirname, "src/embed.jsx"),
      name: "AFMWidgetBundle",
      formats: ["iife"],
      fileName: () => "widget.js",
    },
  },
});
