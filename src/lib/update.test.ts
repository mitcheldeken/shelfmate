import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { AWAY_MS, isNewer, quietMoment, shellAssets } from "./update";

const shell = (js: string, css: string) => `<!doctype html><html><head>
<script type="module" crossorigin src="/assets/index-${js}.js"></script>
<link rel="stylesheet" crossorigin href="/assets/index-${css}.css">
</head><body><div id="root"></div></body></html>`;

describe("shellAssets", () => {
  it("names the built files of a shell, sorted and once each", () => {
    expect(shellAssets(shell("AAA", "BBB") + '<link rel="modulepreload" href="/assets/index-AAA.js">')).toEqual(["/assets/index-AAA.js", "/assets/index-BBB.css"]);
  });

  it("finds nothing in a page that is not a built shell", () => {
    expect(shellAssets('<script type="module" src="/src/main.tsx"></script>')).toEqual([]);
  });

  it("uses the pattern the service worker stores files by", () => {
    const worker = readFileSync(new URL("../../public/sw.js", import.meta.url), "utf8");
    expect(worker).toContain(String.raw`/\/assets\/[^"'\s>)]+/g`);
  });
});

describe("isNewer", () => {
  const running = shellAssets(shell("AAA", "BBB"));

  it("is false for the build that is running", () => {
    expect(isNewer(running, shellAssets(shell("AAA", "BBB")))).toBe(false);
  });

  it("is true when the script changed", () => {
    expect(isNewer(running, shellAssets(shell("CCC", "BBB")))).toBe(true);
  });

  it("is true when only the stylesheet changed", () => {
    expect(isNewer(running, shellAssets(shell("AAA", "DDD")))).toBe(true);
  });

  it("is true when the shell names more or fewer files", () => {
    expect(isNewer(running, [...running, "/assets/zz-EEE.js"])).toBe(true);
    expect(isNewer(running, running.slice(0, 1))).toBe(true);
  });

  it("is false when either side is unknown", () => {
    expect(isNewer(running, null)).toBe(false);
    expect(isNewer(running, [])).toBe(false);
    expect(isNewer([], shellAssets(shell("CCC", "BBB")))).toBe(false);
  });
});

describe("quietMoment", () => {
  it("is a return after a minute away with nothing touched and nothing open", () => {
    expect(quietMoment({ awayMs: AWAY_MS, touched: false, busy: false })).toBe(true);
    expect(quietMoment({ awayMs: Number.POSITIVE_INFINITY, touched: false, busy: false })).toBe(true);
  });

  it("is not a quick glance at another tab", () => {
    expect(quietMoment({ awayMs: AWAY_MS - 1, touched: false, busy: false })).toBe(false);
  });

  it("is not once the owner has touched the app or has something open", () => {
    expect(quietMoment({ awayMs: AWAY_MS, touched: true, busy: false })).toBe(false);
    expect(quietMoment({ awayMs: AWAY_MS, touched: false, busy: true })).toBe(false);
  });
});
