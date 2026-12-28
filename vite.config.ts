import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { staticPages } from "./sample/static.ts";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

/**
 * A fingerprint of the backend's source (convex/ and the shared/ code it runs). The app keeps the last query
 * results on the device (src/lib/cache.ts); when the code that produces them changes, the fingerprint does too,
 * and results saved in the old shape are thrown away instead of rendered.
 */
function dataVersion() {
  const hash = createHash("sha1");
  for (const dir of ["./convex", "./shared"]) {
    for (const file of readdirSync(here(dir)).sort()) {
      if (file.endsWith(".ts") && !file.endsWith(".test.ts")) hash.update(file).update(readFileSync(here(`${dir}/${file}`)));
    }
  }
  return hash.digest("hex").slice(0, 12);
}

/** `npm run sample`: the same app on invented data, with no backend (sample/README.md). */
const SAMPLE_ALIAS = [{ find: /^(convex\/react|@convex-dev\/auth\/react|@convex-dev\/auth\/methods\/username-password\/react)$/, replacement: here("./sample/client.ts") }];

export default defineConfig(({ mode }) => {
  const sample = mode === "sample";
  // Set outright, so sample mode never reaches a deployment named in .env.local.
  if (sample) process.env.VITE_CONVEX_URL = process.env.VITE_CONVEX_SITE_URL = "https://sample.invalid";
  return {
    // One bundle, no per-route chunks: the routes add about 20 kB gzipped, and every tab then opens without a fetch.
    plugins: [tanstackRouter({ target: "react", autoCodeSplitting: false }), react(), tailwindcss(), ...(sample ? [staticPages()] : [])],
    resolve: { alias: [{ find: "@", replacement: here("./src") }, ...(sample ? SAMPLE_ALIAS : [])] },
    define: { __DATA_VERSION__: JSON.stringify(dataVersion()) },
    build: { chunkSizeWarningLimit: 700, ...(sample ? { outDir: "dist-sample" } : {}) },
  };
});
