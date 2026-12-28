#!/usr/bin/env node
// Council helper: talks to the shelf MCP endpoint so judge agents never need the token.
//   node scripts/council.mjs pending [--all]
//   node scripts/council.mjs packet <bookId> <outFile>      -> writes {system,user} as markdown for a judge
//   node scripts/council.mjs submit <bookId> <judge> <jsonFile>
// Add --prod to any command to talk to the production deployment. Connection: scripts/shelf-mcp.mjs.
import { readFileSync, writeFileSync } from "node:fs";
import { args, call } from "./shelf-mcp.mjs";

const [cmd, ...a] = args;
if (cmd === "pending") {
  const rows = await call("list_books", { include_scored: a.includes("--all") });
  // answered = judges with an answer on file; rerun = those of them to ask again (the answer does not count and the prompt or evidence changed since).
  for (const r of rows) {
    const why = r.notCounted?.length ? `\t(${r.notCounted.join("; ")})` : "";
    console.log(`${r.bookId}\t${r.councilStatus}\t${r.evidenceStatus}\tanswered=[${r.judgesSoFar.join(",")}]\trerun=[${(r.rerun ?? []).join(",")}]\t${r.title} — ${r.authors.join(", ")}${why}`);
  }
} else if (cmd === "packet") {
  const [bookId, out] = a;
  const p = await call("get_judging_packet", { book_id: bookId });
  writeFileSync(out, `# SYSTEM\n\n${p.system}\n\n# USER\n\n${p.user}\n`);
  console.log(`wrote ${out} (${p.title}; evidence ${p.evidenceStatus})`);
} else if (cmd === "submit") {
  const [bookId, judge, file] = a;
  let raw = readFileSync(file, "utf8").trim();
  const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/);
  if (fence) raw = fence[1];
  const start = raw.indexOf("{"), end = raw.lastIndexOf("}");
  const result = JSON.parse(raw.slice(start, end + 1));
  console.log(JSON.stringify(await call("submit_judgement", { book_id: bookId, judge, result }), null, 2));
} else {
  console.log("usage: council.mjs pending [--all] | packet <bookId> <out> | submit <bookId> <judge> <jsonFile>");
}
