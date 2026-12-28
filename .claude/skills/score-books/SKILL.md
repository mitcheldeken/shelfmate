---
name: score-books
description: Run the judging council for the shelf app — score unscored books with several AI models (profile-blind) and submit their judgements. Use when the user says "score my shelf", "run the council", "judge my books" or similar.
---

# Score books (the council)

The shelf app never scores books itself. You orchestrate a council of judge models on the user's own
subscriptions. Judges are **profile-blind**: they rate how much of each feature is present in a book,
never whether the user will like it. Fit is computed later in the app.

Spec: `docs/personality-fit-judge-spec.md`. Rubric, tags and prompt live in `shared/`.

## Steps

1. List what needs judging:
   `node scripts/council.mjs pending`
   (columns: bookId, councilStatus, evidenceStatus, `answered=[…]`, `rerun=[…]`, title, then why any answer
   does not count). Skip rows with evidence `fetching`.
   Default batch: up to 8 books unless the user names a number or titles.

   For each book, work out which judges to run:
   - a default judge runs when it is **not** in `answered`, or when it is in `rerun`;
   - a judge that is in `answered` but not in `rerun` is never run again: its answer either counts, or
     would come out the same (same prompt, same evidence);
   - if no default judge qualifies and `claude-fable` is not in `answered`, run `claude-fable` as a third judge;
   - if nothing qualifies, skip the book and report it as stuck, with the reason from the last column.

2. Write one packet per book into the session scratchpad (never into the repo):
   `node scripts/council.mjs packet <bookId> <scratch>/council/<bookId>.md`
   The file contains the exact SYSTEM and USER prompt (rubric, tag vocabulary, evidence, JSON schema).

3. Run **at least two judges from different model families**, in parallel. Default council:
   - a Claude judge (native Agent, model `opus`) → judge id `claude-opus`
   - a GPT judge (`delegate_task`, model `gpt-6.1-sol`) → judge id `gpt-6.1-sol`
   Give each judge the list of packet paths it has to answer and an output directory. One judge agent may
   handle the whole batch. Judge brief (adapt paths):

   > You are a judge for a book-rating council. For each packet file listed, read it fully. Act exactly as
   > the SYSTEM section instructs, answering the USER section. Write ONLY the JSON object (no prose, no
   > fences) to `<outdir>/<bookId>.<judge>.json`. Do not browse the web, do not read other judges' files,
   > do not edit anything else. Report the files you wrote.

   Do not pass the MCP token or the user's personality to judges.

4. Submit every result:
   `node scripts/council.mjs submit <bookId> <judge-id> <file>`
   Read the returned `warnings`; if a judge returned invalid JSON or many unknown ids, re-run that judge once.
   A warning that the judge "scored only N of M features" is not an error: do not re-run for it.

5. Report: books scored, judges used, any split features (`spread ≥ 2`) worth mentioning, books that are
   still partly judged or stuck (with the reason), and failures.

## Notes
- A book is scored once two judges have each scored at least half of the rubric (`QUORUM` and
  `MIN_JUDGE_COVERAGE` in `shared/council.ts`). A judge that scores less still adds its votes to the
  medians but leaves the book partly judged. A third judge (e.g. `claude-fable`) is welcome for contested
  books. Re-submitting with the same judge id replaces that judge's earlier answer.
- The book's year in the packet is a catalogue year and is often an edition year. It never decides
  identity; do not "correct" a judge that reports a different first-publication year.
- With the MCP server connected (`claude mcp add --transport http shelf <site>/mcp --header "Authorization: Bearer …"`)
  the same tools exist as `list_books`, `get_judging_packet`, `submit_judgement`, `search_books`, `add_book`.
