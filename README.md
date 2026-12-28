# Shelfmate

A bookshelf for books you want to read, where every book gets a grade for how well it fits you and shows the reasons behind it.

![A list of four books with the sheet for Middlemarch open: grade 70, Promising, with four reasons for it, each with a score, a line of evidence and a source number](docs/images/book-sheet.png)

The screenshot shows sample data. The reader, the scores and the judges are invented.

## Try it

Open the [demo](https://shelfmate-kappa.vercel.app), or run it yourself. You need Node 24 or newer. No account, backend or model key.

```sh
npm install
npm run sample
```

This runs the real screens on 18 books. Open a book to read its reasons, compare two books, move things around on a board, or pick other starting preferences (by personality type) under the gear icon and watch the grades change. Changes last until you reload. Adding books and running judges need the full setup below, and the app says so where it matters.

`npm run build:sample` writes the same demo to `dist-sample` as static files.

## How a book gets its grade

1. **Collect evidence.** The backend looks a book up in public catalogs and Wikipedia and stores what it finds as numbered sources.
2. **Two AI judges describe the book.** Each gets the same packet: the evidence and a rubric of features such as warmth, ideas, threat and momentum. They score how much of each is in the book, from 0 to 4, and cite a source. They are told nothing about the reader, so a judge cannot bend its scores toward a type. They do not rate quality. The app does not call the models itself. You run them by hand or with an agent over MCP.
3. **The app checks and combines the answers.** A score without a valid source counts as unknown. So does one from memory, unless the judge knows the book well. The app takes the median and shows where the judges disagree. A book counts as scored once two judges have each scored at least half of the rubric.
4. **The app computes the grade.** No model is involved here, so the same scores and profile always give the same grade.

### The formula

A personality type is only a starting point: it picks a set of preference cards ([`shared/cards.ts`](shared/cards.ts)). Each card gives a few features a weight, with a one-line reason. You can overrule any weight.

```
grade = 50 + 100 × Σ (weight × (score − baseline) / 4) / Σ |weight|
```

The baseline is what an ordinary book scores on that feature, so an ordinary book lands at 50. Scores a judge gave from memory count for 0.7. If less than 60% of the total weight is known, the app shows no grade. The names are Strong from 75, Promising from 60, Mixed from 40 and Weak below that.

In the screenshot, "Groups & belonging" scores 4 against a baseline of 2. The sample reader gives it a weight of 2, and all their weights for fiction add up to 18.3. That is 100 × 2 × (4 − 2) / 4 / 18.3, or about 5 points. The app lists the features that moved the grade most, for and against, with this arithmetic behind each.

The code is in [`shared/fit.ts`](shared/fit.ts) and [`shared/council.ts`](shared/council.ts). The full design is in [`docs/personality-fit-judge-spec.md`](docs/personality-fit-judge-spec.md).

## What calibration changed

The first baselines were a guess: most books would score 0 or 1 on most features. The judges did not score that way. Nearly every score sat above its baseline, so grades bunched in the upper half and an ordinary book looked like a good fit.

The baselines are now measured. Each is the median score that two judges from different model families gave a varied set of books, chosen without regard to anyone's taste. Fiction and non-fiction are measured apart, because a normal amount of "factual" differs between them. The set also has invented titles, which a judge should refuse to score.

The method and the book list are in [`docs/calibration`](docs/calibration/README.md). The scores from the original runs are not included.

## Limits

- **Personality types are a way to state preferences here, not science.** Little research links MBTI or Enneagram types to taste in books. The cards are a convention that you can read and change.
- A grade does not predict whether you will enjoy a book.
- The cut-offs between Strong, Promising, Mixed and Weak are drafts. Nobody has checked them against people's own ratings yet.
- The non-fiction baselines come from a short list and are provisional.
- One deployment serves one reader.

## Full setup

The frontend is React, TanStack Router and Tailwind, built with Vite. The backend is [Convex](https://convex.dev).

```sh
npm install
npx convex dev    # leave running; creates a deployment and writes .env.local
```

In a second terminal, make a token for the scoring endpoint. Set it on the deployment, and add it to `.env.local`, where the scripts read it:

```sh
TOKEN=$(openssl rand -hex 32)
npx convex env set MCP_TOKEN "$TOKEN"
echo "MCP_TOKEN=$TOKEN" >> .env.local
npm run dev
```

Open the address Vite prints and choose "First time? Create the owner account". **The first account made on a deployment becomes its only owner**, so do this right after you deploy. Then pick your types under the gear icon and add a book.

[`.env.example`](.env.example) lists every setting. `GOOGLE_BOOKS_API_KEY` is optional and goes on the deployment.

To host it, run `npx convex deploy`, set `MCP_TOKEN` there with `npx convex env set --prod`, and build the frontend with `VITE_CONVEX_URL` and `VITE_CONVEX_SITE_URL` pointing at that deployment. `vercel.json` holds the rewrites for Vercel.

### Score books by hand

The app never calls a model. You can carry the packets to any two models yourself, in a chat window if you like:

```sh
node scripts/council.mjs pending                                # books to judge, with their ids
node scripts/council.mjs packet <bookId> packet.md              # the full prompt for one book
node scripts/council.mjs submit <bookId> <judge-name> answer.json
```

1. Wait until `pending` shows the book's evidence as `ready`, then write its packet.
2. Give the whole packet, unchanged, to a model. Save its reply as `answer.json`. A reply wrapped in a code block is fine.
3. Submit it under a name for that model, such as `model-a`. The status becomes `partial`.
4. Repeat with a model from another family and another name. The status becomes `scored` and the grade appears.

`submit` prints warnings for scores it did not count. Submitting again under the same name replaces the earlier answer.

### Score books with an agent

I run the judges from [T3 Code](https://t3.codes) with the skill in [`.claude/skills/score-books`](.claude/skills/score-books/SKILL.md). Any MCP client can use the same tools at `<VITE_CONVEX_SITE_URL>/mcp`, with the token as a bearer header. They can also search the library, explain a grade and save a reading list. [`docs/development.md`](docs/development.md) covers the button in the app that starts this.

## Working on the code

```sh
npm run typecheck
npm test
npm run build:sample
```

| Folder | What is in it |
|---|---|
| `shared/` | Rubric, cards, fit formula, judge checks. No framework code, and most of the tests |
| `convex/` | Database, sign-in, evidence lookup, MCP endpoint |
| `src/` | The app |
| `sample/` | Invented data and the in-memory stand-in for the backend |
| `scripts/` | Command line tools for scoring, questions and calibration |

[`docs/development.md`](docs/development.md) explains how the app stays usable while the network is slow, how fiction and non-fiction are kept apart, and the remaining scripts.

## License

[MIT](LICENSE)
