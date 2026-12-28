// Client for the shelf MCP endpoint, shared by council.mjs and library.mjs so agents never handle the token.
// `--prod` talks to the production deployment (PROD_CONVEX_SITE_URL / PROD_MCP_TOKEN).
// Reads SHELF_MCP_URL / MCP_TOKEN from the environment or .env.local (VITE_CONVEX_SITE_URL + /mcp).
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const env = {};
// A git worktree (T3 Code runs in one) has no .env.local; fall back to the main checkout's.
const mainCheckout = () => {
  try {
    return dirname(execFileSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir"], { cwd: root, encoding: "utf8" }).trim());
  } catch {
    return root;
  }
};
const envFile = process.env.SHELF_ENV_FILE ?? [root, mainCheckout()].map((d) => resolve(d, ".env.local")).find(existsSync);
if (envFile && existsSync(envFile)) for (const l of readFileSync(envFile, "utf8").split("\n")) { const m = l.match(/^([A-Z_]+)=(.*)$/); if (m) env[m[1]] = m[2]; }

const argv = process.argv.slice(2);
export const prod = argv.includes("--prod");
/** The command line without `--prod`. */
export const args = argv.filter((x) => x !== "--prod");

const site = prod ? env.PROD_CONVEX_SITE_URL : env.VITE_CONVEX_SITE_URL;
const url = process.env.SHELF_MCP_URL ?? (site ? site + "/mcp" : null);
const token = process.env.MCP_TOKEN ?? (prod ? env.PROD_MCP_TOKEN : env.MCP_TOKEN);
if (!url || !token) { console.error(prod ? "Missing PROD_CONVEX_SITE_URL or PROD_MCP_TOKEN" : "Missing SHELF_MCP_URL/VITE_CONVEX_SITE_URL or MCP_TOKEN"); process.exit(1); }

export async function call(name, toolArgs) {
  const r = await fetch(url, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: toolArgs } }) });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  const j = await r.json();
  const text = j.result?.content?.[0]?.text ?? JSON.stringify(j);
  if (j.result?.isError) throw new Error(text);
  try { return JSON.parse(text); } catch { return text; }
}
