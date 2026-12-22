import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// the embedded build: the module entry a host imports, into dist/embed
// beside the standalone build. relative URLs let it load from under
// whatever path the host serves Ranger at, and manifest.json names the
// hashed entry under the key src/embed.tsx, so a host can tell a new
// build from the one it loaded.
export default defineConfig({
  plugins: [react()],
  base: "./",
  publicDir: false,
  build: {
    outDir: "dist/embed",
    emptyOutDir: true,
    assetsDir: "",
    // the first versions with light-dark(). below them it is compiled to
    // variables that need color-scheme set in this stylesheet, and embedded
    // it is the host that sets it.
    cssTarget: ["chrome123", "edge123", "firefox120", "safari17.5"],
    manifest: "manifest.json",
    rollupOptions: {
      input: { embed: "src/embed.tsx" },
      preserveEntrySignatures: "exports-only",
    },
  },
});
