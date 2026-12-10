import { defineConfig } from "vite";

// public/ 配下（WebViewer 本体と DOCX）はビルドせずにそのまま配信する
export default defineConfig({
  server: { port: 8080, open: true },
  preview: { port: 8080, open: true },
});
