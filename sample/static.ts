/**
 * The sample build is plain files, so it has to open on any static host without rewrite rules: every address the
 * demo links to gets its own copy of the page, and 404.html (which most hosts serve for the rest) is one more.
 */
import { copyFileSync, mkdirSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { Plugin } from "vite";

/** Written out, because the Vite config cannot load the fixtures; fixtures.test.ts checks the lists and the board are all here. */
export const pages = ["next", "compare", "lists", "lists/winter", "lists/book-club", "boards", "boards/winter-reading", "council", "settings"];

export function staticPages(): Plugin {
  let out = "";
  return {
    name: "shelf-sample-static-pages",
    configResolved: (c) => void (out = resolve(c.root, c.build.outDir)),
    // There is no backend to connect to early.
    transformIndexHtml: (html) => html.replace(/^.*rel="preconnect".*\n/m, ""),
    closeBundle() {
      rmSync(resolve(out, "sw.js"), { force: true }); // the sample registers no service worker
      for (const file of [...pages.map((p) => `${p}/index.html`), "404.html"]) {
        mkdirSync(dirname(resolve(out, file)), { recursive: true });
        copyFileSync(resolve(out, "index.html"), resolve(out, file));
      }
    },
  };
}
