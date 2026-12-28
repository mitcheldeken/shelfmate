# Development notes

Setup is in the [main README](../README.md).

## Local-first

The app opens and responds from the device; the network catches up behind it.

- **Queries** go through `useQuery` in `src/lib/live.ts`, never `convex/react`'s. It answers from a snapshot of the last results (IndexedDB, `src/lib/cache.ts`) until the live result arrives, so a screen seen before does not wait. The shell keeps every section and board subscribed (`Warm` in `src/routes/__root.tsx`). The snapshot is cleared on sign-out and discarded when `convex/` or `shared/` change (`__DATA_VERSION__` in `vite.config.ts`).
- **Mutations** go through `useMutation` in the same file. It applies the mutation's optimistic update from `src/lib/optimistic.ts`; add one there when you add a mutation, mirroring its handler. Rows the server has not confirmed carry a `pending:` id (`isPending`) and must stay out of further mutations.
- **The app shell** is served by a service worker (`public/sw.js`, production builds only): stored copy first, refreshed in the background.
- **A new deploy** reaches an app that is left open or only ever resumed (`src/lib/update.ts`). The page asks the worker for the newest shell when it opens, when it comes back to the front, and every half hour. It reloads onto a newer one when that interrupts nothing: on return after a minute away, after a minute in the background, or on the next move to another page. It never reloads while a field has the cursor, a dialog is open, a change is still being sent, or something on screen is marked `data-unsaved`; put that attribute on any editor that holds text until Save.

## Fiction and non-fiction

Every book is filed as fiction or non-fiction (`medium`), which picks its rubric, its baselines and its tag vocabulary. The kind is guessed from catalogue subjects, Google Books categories and the Wikipedia lead (`shared/medium.ts`) until a book is judged; after that only the owner changes it, in the book editor, which offers a re-judge.

The two kinds are never pooled: the shelf, Next, the filters and the compare picker show one at a time (`shared/kind.ts`, `src/lib/kind.ts`, `KindSwitch`), and `scripts/library.mjs` lists them apart.

```sh
npx convex run books:mediumReview [--prod]                                    # books whose kind disagrees with the catalogue
npx convex run books:setMedium '{"bookId":"…","medium":"nonfiction_book"}'    # refile one; it goes back to the council
```

## Council

Scoring by hand is in the main README. From the app, the Council page's **Run the council** button, and the optional "run automatically when a book is added", POST to a T3 Code webhook task. That task's prompt runs the `score-books` skill on your machine. Set its URL on each deployment with `npx convex env set [--prod] T3_COUNCIL_WEBHOOK_URL '<url>'`. A task for production passes `--prod` to `scripts/council.mjs`, which then reads `PROD_CONVEX_SITE_URL` and `PROD_MCP_TOKEN` from `.env.local`.

## Ask the shelf

Questions about the library ("what should I read next?", "which of these have found family?", "why does this one fit me?") are asked in T3 Code, not in the app: the app has no model inside it. The `ask-shelf` skill reads the shelf over the same MCP endpoint and answers from it.

```sh
node scripts/library.mjs --prod                                  # every book with its fit, reasons, tags, lists and boards
node scripts/library.mjs book <bookId> --prod                    # one book in full, with the judges' evidence
node scripts/library.mjs save-list "Read next" <bookId>… --prod  # keep an answer as a list in the app
```

The MCP tools behind them are `get_library`, `explain_book` and `save_list` (`convex/library.ts`, `shared/library.ts`). They carry the owner's profile, so they are never given to council judges.

## Deciding and correcting

- **Next** (`/next`) ranks scored books by grade with their main reason, reservation and evidence gaps; **Compare** (`/compare?a=&b=`) shows where two books differ for your profile (`shared/next.ts`).
- **Feedback**: under each grade, say whether it feels too high, about right or too low, and dispute a reason. Nothing changes a weight by itself; repeated signals become suggestions on the Profile page (`shared/feedback.ts`, `convex/feedback.ts`).
- **Non-fiction** books get their own rubric version, examples, module features (practical use, argued with evidence, told as a story), baselines and tags. The medium is guessed from catalogue data until a book is judged; change it in the book editor (`shared/medium.ts`).
- **Restore**: on an empty shelf, Settings can rebuild everything from an export file (`convex/restore.ts`, `shared/restore.ts`; compare two exports with `node scripts/restore-check.mjs before.json after.json`).
- **Calibration**: `node scripts/calibrate.mjs dump|report` compares grades with blind expectations and suggests band cut-offs and baselines (`docs/calibration/`).
