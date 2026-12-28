---
name: ask-shelf
description: Answer questions about the owner's shelf (the book wishlist app) from its real data — what to read next, which books share a trope, why a book fits or doesn't, what is still unjudged — and file an answer as a list in the app when asked. Use when the user says "ask my shelf", "what should I read next", "which of my books…", "why does X fit me", "make a list of…" or asks anything else about the books on their shelf.
---

# Ask the shelf

The shelf app has no model inside it. Questions about the library are answered here, from the app's own
data, and an answer can be written back as a list. The same split as the council: the app stores and
shows, T3 Code thinks.

## Steps

1. Read the whole shelf, once per conversation:
   `node scripts/library.mjs --prod`
   Every book, best fit first: fit grade (0 to 100) and band, the reasons for and against, unknowns, tags,
   lists and boards, plus the owner's profile. A wishlist fits in context whole, so read it and reason
   over it; do not grep it.
   - `--prod` is the owner's production shelf. Leave it out only when asked about the dev deployment.
   - Re-read it after anything changed (a council run, a book added, a list saved).

2. Answer from that data. For "why this one?", or before a recommendation that leans on one book, get it
   in full:
   `node scripts/library.mjs book <bookId> --prod`
   That adds the description, the judges' evidence for each reason with its sources, every rubric feature
   with judge disagreement (`spread` of 2 or more), and which parts of the profile each reason matters to.

3. Only when the owner asks to keep an answer, file it as a list:
   `node scripts/library.mjs save-list "<name>" <bookId> <bookId> … --prod`
   It creates the list when no list has that name and otherwise adds to it. `--replace` makes the list
   hold exactly these books; use it only when the owner asks to redo a list. Books are never removed from
   the shelf. Say what was written: the list name, how many books were added, and that it shows under
   Lists in the app.

## How to answer

- Lead with the answer: the book or books, then the reasons. Name books by title and author.
- Give the grade with its reasons, never the grade alone. The reasons are the product: "Systems 4/4" means
  the judges found a lot of it in the book, and the profile says how much the owner cares.
- Fiction and non-fiction are two shelves. They are judged on different rubrics against different
  baselines, and the owner never weighs one against the other. Answer "what next?" for one kind (ask
  which, or give each its own answer), and never rank, compare or mix grades across the two. A list may
  hold both; say so when a list you file does.
- The grade models personality fit. It is not a quality rating and not a prediction; say "fits" or "does
  not fit", not "good" or "bad".
- Unknown stays unknown. A book awaiting the council has no grade: say so, and do not guess one. A partly
  judged book (fewer than two judges scored most of the rubric) has a provisional grade: say that too.
- Keep two sources apart. What the shelf says (scores, tags, evidence) is one; what you know about a book
  from your own memory is the other. Use both, and mark the second as yours.
- No spoilers. The books are unread. The tool already withholds evidence the judges marked as a spoiler;
  do not add any from memory.
- Link a book to its page when it helps: `<app address>/?book=<bookId>`.
- If the question needs scores that are missing, offer to run the council (`score-books` skill) instead
  of estimating.

## Notes

- Never hand this data to council judges. Judges are profile-blind; this output carries the profile.
- Adding a book the owner mentions: with the MCP server connected, `search_books` then `add_book`.
  Otherwise ask them to add it in the app.
- With the MCP server connected the same three tools exist as `get_library`, `explain_book` and
  `save_list`. Use `scripts/library.mjs` otherwise; it reads the token from `.env.local` so you never
  handle it.
