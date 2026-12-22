import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Forge serves Custom UI from a sub-path, so asset URLs must be relative.
export default defineConfig({
  base: "./",
  plugins: [react()],
  build: { outDir: "build", emptyOutDir: true },
});
