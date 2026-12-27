import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// The app lives in web/ and imports the engine from ../core.
export default defineConfig({
  root: __dirname,
  base: "./",
  plugins: [react()],
  server: { fs: { allow: [".."] } },
  build: { outDir: "dist", emptyOutDir: true },
});
