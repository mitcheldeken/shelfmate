# Calibration

A grade is a distance from what an ordinary book scores. This is how to measure "ordinary" and how to check the grades against people. The scores from the author's own runs are not in this repository; `golden-set.json` holds the books and three invented profiles.

## Measure the baselines

1. Add the books in `golden-set.json` to a throwaway deployment and let at least two judges from different model families score them (see "Score books by hand" in the main README).
2. `node scripts/calibrate.mjs dump books.json` saves every book's consensus scores.
3. The baseline of a feature is the median score over the set, to the nearest half. Fiction and non-fiction are measured apart. Put the values in `shared/rubric.ts`.

The invented titles must come back with identity "ambiguous", familiarity "none" and only null scores. If a judge claims to know them, fix the prompt first.

## Compare grades with people

`node scripts/calibrate.mjs report <books.json> <rater.json>... --books <dump.json>` compares the app's grades with blind ratings: rank correlation, band agreement, suggested band cut-offs and baselines that look off. It never writes to a deployment.

- `books.json`: `{ "books": [{ "id": "B01", "title": "Beach Read" }] }`
- `rater.json`: `{ "rater": "ann", "ratings": [{ "id": "B01", "profile": "esfj", "band": "Promising", "grade": 65 }] }`

The band cut-offs in `shared/fit.ts` have not been fitted this way yet.
