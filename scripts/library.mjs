#!/usr/bin/env node
// Library helper: read the shelf to answer the owner's questions, and file an answer as a list.
//   node scripts/library.mjs [--json]                           -> the whole shelf, best fit first
//   node scripts/library.mjs book <bookId>                      -> one book in full (JSON), for "why this one?"
//   node scripts/library.mjs save-list <name> <bookId...> [--replace]
// Add --prod to any command to talk to the production deployment. Connection: scripts/shelf-mcp.mjs.
import { args, call } from "./shelf-mcp.mjs";

const flags = new Set(args.filter((x) => x.startsWith("--")));
const [cmd, ...a] = args.filter((x) => !x.startsWith("--"));

try {
  if (cmd === undefined) {
    const lib = await call("get_library", {});
    console.log(flags.has("--json") ? JSON.stringify(lib, null, 2) : render(lib));
  } else if (cmd === "book" && a[0]) {
    console.log(JSON.stringify(inReadingOrder(await call("explain_book", { book_id: a[0] })), null, 2));
  } else if (cmd === "save-list" && a.length >= 2) {
    const [name, ...bookIds] = a;
    console.log(JSON.stringify(await call("save_list", { name, book_ids: bookIds, replace: flags.has("--replace") }), null, 2));
  } else {
    console.log("usage: library.mjs [--json] | book <bookId> | save-list <name> <bookId...> [--replace]   (add --prod for production)");
    process.exitCode = 1;
  }
} catch (e) {
  console.error(String(e.message ?? e).split("\n")[0].replace(/^(Error: )+(Uncaught ConvexError: )?/, "Error: "));
  process.exitCode = 1;
}

/** Convex returns object keys sorted; put the book first, then the fit, then the long feature table. */
function inReadingOrder(book) {
  const first = ["title", "subtitle", "authors", "creators", "year", "pages", "kind", "bookId", "added", "status", "evidenceStatus", "judges", "excludedJudges", "thinJudges", "oneLine", "description", "subjects", "tags", "proposedTags", "lists", "boards", "profile", "scale", "fit", "features"];
  return Object.fromEntries([...first.filter((k) => k in book).map((k) => [k, book[k]]), ...Object.entries(book).filter(([k]) => !first.includes(k))]);
}

function render(lib) {
  const { counts: c } = lib;
  let shelf;
  const named = (xs) => (xs.length ? xs.map((x) => `${x.name} (${x.books})`).join(" · ") : "none");
  const out = [
    `# Shelfmate: ${c.books} books (${c.scored} scored, ${c.partial} partly judged, ${c.awaiting} awaiting the council)`,
    `Profile: ${lib.profile ? `${lib.profile.label} ${JSON.stringify({ ...lib.profile, label: undefined })}` : "not set, so no book has a fit grade"}`,
    `Lists: ${named(lib.lists)}`,
    `Boards: ${named(lib.boards)}`,
    "",
    lib.scale,
  ];
  // Fiction and non-fiction are two shelves: each is listed, and ranked, on its own.
  const kinds = [...new Set(lib.books.map((b) => b.kind ?? "fiction"))].sort();
  for (const b of [...lib.books].sort((x, y) => kinds.indexOf(x.kind ?? "fiction") - kinds.indexOf(y.kind ?? "fiction"))) {
    if (kinds.length > 1 && b.kind !== shelf) {
      shelf = b.kind;
      out.push("", `# ${shelf === "non-fiction" ? "Non-fiction" : "Fiction"} (${lib.books.filter((x) => (x.kind ?? "fiction") === shelf).length} books, best fit first; grades are not comparable with the other kind)`);
    }
    const facts = [b.year, b.pages && `${b.pages} pp`].filter(Boolean).join(", ");
    const fit = b.grade != null ? `${b.grade} ${b.band}` : b.band ?? (b.status === "awaiting" ? "Awaiting council" : "No grade");
    out.push(
      "",
      `## [${fit}] ${b.title}${b.subtitle ? `: ${b.subtitle}` : ""} | ${b.authors.join(", ")}${facts ? ` (${facts})` : ""}`,
      `id ${b.bookId} · added ${b.added} · ${b.status}, ${b.judges} judge${b.judges === 1 ? "" : "s"}${b.known != null ? ` · ${b.known}% of what matters known` : ""}${b.harmFlag ? " · graphic harm above tolerance" : ""}`,
    );
    if (b.oneLine) out.push(b.oneLine);
    if (b.for.length) out.push(`For: ${b.for.join(", ")}`);
    if (b.against.length) out.push(`Against: ${b.against.join(", ")}`);
    if (b.unknown.length) out.push(`Unknown: ${b.unknown.join(", ")}`);
    if (b.tags.length) out.push(`Tags: ${b.tags.join(", ")}`);
    if (b.lists.length || b.boards.length) out.push([b.lists.length && `Lists: ${b.lists.join(", ")}`, b.boards.length && `Boards: ${b.boards.join(", ")}`].filter(Boolean).join(" · "));
  }
  return out.join("\n");
}
