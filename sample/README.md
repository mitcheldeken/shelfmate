# Sample mode

`npm run sample` runs the real app on invented data, with no backend, account or model key. `npm run build:sample` writes the same thing to `dist-sample` as plain files for any static host.

- `fixtures.ts` holds an invented reader and 18 well-known books. The scores and judge names are invented; no model produced them. The one-line evidence texts are hand-written. The app's own code (`shared/council.ts`, `shared/fit.ts`) turns the scores into medians, tags and grades.
- `client.ts` stands in for `convex/react` and `@convex-dev/auth`. Queries answer from the fixtures. Mutations run the app's own optimistic updates and keep the result in memory, so lists, boards, feedback and the profile work until a reload.
- `static.ts` writes a copy of the page for every address in the demo, so a deep link opens on a host without rewrite rules.
- What needs a server is hidden, with a line saying so: adding books, editing details and covers, running judges, export, restore and sign-in (`SAMPLE` in `src/lib/sample.ts`).
- Books have no cover image, so the app draws its own cloth cover.

Do not copy a real reader's profile, library, notes or scores into the fixtures.
