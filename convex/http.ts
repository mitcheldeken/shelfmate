// MCP server (Streamable HTTP, stateless JSON responses): the judging council, and questions about the library.
// Endpoint: POST {CONVEX_SITE_URL}/mcp with `Authorization: Bearer $MCP_TOKEN`.
import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { httpAction, type ActionCtx } from "./_generated/server";
import { searchGoogle, searchOpenLibrary } from "./sources";
import { mergeHits } from "../shared/search";

const PROTOCOL = "2025-06-18";

const TOOLS = [
  {
    name: "list_books",
    description:
      "List books on the shelf. By default only books that still need council judging (awaiting or partial). Each row shows which judges already answered (judgesSoFar), which of those to ask again because their answer does not count and the prompt or evidence changed since (rerun), and why answers do not count (notCounted). Do not ask a judge again that is in judgesSoFar but not in rerun.",
    inputSchema: { type: "object", properties: { include_scored: { type: "boolean" } } },
  },
  {
    name: "get_judging_packet",
    description:
      "Get the complete judge prompt for one book: `system` and `user` (rubric, tag vocabulary, evidence pack, JSON schema). Give BOTH to each judge model unchanged; the judge must return only the JSON.",
    inputSchema: { type: "object", required: ["book_id"], properties: { book_id: { type: "string" } } },
  },
  {
    name: "submit_judgement",
    description:
      "Submit one judge's JSON result for a book. `judge` identifies the model (e.g. 'claude-opus-5-5', 'gpt-6.1-sol'). Re-submitting with the same judge replaces it. Returns aggregation status and validation warnings.",
    inputSchema: {
      type: "object",
      required: ["book_id", "judge", "result"],
      properties: { book_id: { type: "string" }, judge: { type: "string" }, result: { type: "object", description: "The judge's JSON output" } },
    },
  },
  {
    name: "get_book",
    description: "Get a book's aggregated enrichment (feature medians, spread, tags, judges).",
    inputSchema: { type: "object", required: ["book_id"], properties: { book_id: { type: "string" } } },
  },
  {
    name: "search_books",
    description: "Search Open Library and Google Books. Returns hits that can be passed to add_book.",
    inputSchema: { type: "object", required: ["query"], properties: { query: { type: "string" } } },
  },
  {
    name: "add_book",
    description: "Add a search hit (object returned by search_books) to the shelf.",
    inputSchema: { type: "object", required: ["hit"], properties: { hit: { type: "object" } } },
  },
  {
    name: "get_library",
    description:
      "The whole shelf for answering the owner's questions: every book with its fit grade (0 to 100) for the owner's profile, the reasons for and against, unknowns, tags, and the lists and boards it is on, plus the profile and all lists and boards. Best fit first. Not for judges: it carries the owner's personality.",
    inputSchema: { type: "object", properties: {} },
  },
  {
    name: "explain_book",
    description:
      "One book in full, for 'why this one?': description, the fit reasoning with the judges' evidence and sources, every rubric feature with its score and judge disagreement, tags, lists and boards. Spoiler evidence is withheld. Not for judges.",
    inputSchema: { type: "object", required: ["book_id"], properties: { book_id: { type: "string" } } },
  },
  {
    name: "save_list",
    description:
      "File books into a list by name so an answer shows up in the app. Creates the list when no list has that name, otherwise adds to it. With `replace` the list ends up holding exactly these books. Books are never removed from the shelf. Only call when the owner asked for a list.",
    inputSchema: {
      type: "object",
      required: ["name", "book_ids"],
      properties: { name: { type: "string" }, book_ids: { type: "array", items: { type: "string" } }, replace: { type: "boolean" } },
    },
  },
];

type Rpc = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> };

const text = (data: unknown) => ({ content: [{ type: "text", text: typeof data === "string" ? data : JSON.stringify(data, null, 2) }] });

async function callTool(ctx: ActionCtx, name: string, a: Record<string, unknown>) {
  switch (name) {
    case "list_books":
      return text(await ctx.runQuery(internal.council.pending, { includeScored: !!a.include_scored }));
    case "get_judging_packet":
      return text(await ctx.runQuery(internal.council.packet, { bookId: a.book_id as Id<"books"> }));
    case "submit_judgement":
      return text(await ctx.runMutation(internal.council.submit, { bookId: a.book_id as Id<"books">, judge: String(a.judge), result: a.result }));
    case "get_book":
      return text(await ctx.runQuery(internal.mcp.bookSummary, { bookId: a.book_id as Id<"books"> }));
    case "search_books": {
      const q = String(a.query ?? "");
      const [ol, g] = await Promise.all([searchOpenLibrary(q).catch(() => []), searchGoogle(q).catch(() => [])]);
      return text(mergeHits(q, ol, g, 12));
    }
    case "add_book":
      return text(await ctx.runMutation(internal.mcp.addBook, { hit: a.hit }));
    case "get_library":
      // Unindented: the whole shelf goes into the asking model's context.
      return text(JSON.stringify(await ctx.runQuery(internal.library.snapshot, {})));
    case "explain_book":
      return text(await ctx.runQuery(internal.library.explain, { bookId: String(a.book_id) }));
    case "save_list":
      return text(
        await ctx.runMutation(internal.library.saveList, {
          name: String(a.name ?? ""),
          bookIds: Array.isArray(a.book_ids) ? a.book_ids.map(String) : [],
          replace: a.replace === true,
        }),
      );
    default:
      throw new Error(`Unknown tool ${name}`);
  }
}

async function handle(ctx: ActionCtx, msg: Rpc) {
  const ok = (result: unknown) => ({ jsonrpc: "2.0", id: msg.id ?? null, result });
  const fail = (code: number, message: string) => ({ jsonrpc: "2.0", id: msg.id ?? null, error: { code, message } });
  switch (msg.method) {
    case "initialize":
      return ok({
        protocolVersion: (msg.params?.protocolVersion as string) ?? PROTOCOL,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: "shelfmate", version: "1.0.0" },
        instructions:
          "Shelfmate bookshelf. To score books: list_books → for each book get_judging_packet → run each judge model on (system,user) → submit_judgement per judge. A book is scored once two judges have each scored at least half of the rubric. To answer the owner's questions about their library: get_library (everything, with fit), explain_book for one book in depth, save_list when they want the answer kept as a list. Judges never get these three.",
      });
    case "ping":
      return ok({});
    case "tools/list":
      return ok({ tools: TOOLS });
    case "tools/call":
      try {
        return ok(await callTool(ctx, String(msg.params?.name), (msg.params?.arguments as Record<string, unknown>) ?? {}));
      } catch (e) {
        return ok({ ...text(`Error: ${e instanceof Error ? e.message : String(e)}`), isError: true });
      }
    default:
      return msg.id === undefined ? null : fail(-32601, `Method not found: ${msg.method}`);
  }
}

function authorized(req: Request) {
  const want = process.env.MCP_TOKEN;
  const got = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? "";
  if (!want || got.length !== want.length) return false;
  let diff = 0;
  for (let i = 0; i < want.length; i++) diff |= want.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

const http = httpRouter();

http.route({
  path: "/mcp",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    if (!authorized(req)) return new Response("Unauthorized", { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
    let body: Rpc | Rpc[];
    try {
      body = await req.json();
    } catch {
      return Response.json({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } }, { status: 400 });
    }
    const msgs = Array.isArray(body) ? body : [body];
    const out = (await Promise.all(msgs.map((m) => handle(ctx, m)))).filter(Boolean);
    if (!out.length) return new Response(null, { status: 202 });
    return Response.json(Array.isArray(body) ? out : out[0], { headers: { "MCP-Protocol-Version": PROTOCOL } });
  }),
});

http.route({
  path: "/mcp",
  method: "GET",
  handler: httpAction(async () => new Response("Method Not Allowed", { status: 405, headers: { Allow: "POST" } })),
});

export default http;
