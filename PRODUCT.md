# Product

## Platform

web

## Stack

TanStack Router SPA (Vite, React) with a Convex backend (database, file storage, auth, HTTP actions). The frontend is static files; the author hosts it on Vercel. Convex hosts the MCP endpoint used by the judging council and for questions about the library.

## Users

One person per deployment: the owner, a reader who wants a place to collect, arrange and think about books they want to read. The first account created is the only one.

## Product Purpose

A private digital bookshelf for a wishlist. Search any book, add it, and see it as a physical-feeling book (its cover, enriched) instead of a row in a list. Organize books in named lists or spatially on whiteboards. Each book is enriched with two explainable layers:

1. **Personality fit**: descriptive feature scores (25-feature core rubric, spec v1 in `docs/personality-fit-judge-spec.md`) produced by a council of AI judges, turned into a fit grade from 0 to 100 for the owner's personality profile with clear for / against / unknown reasoning. No magic box.
2. **Book-space tags**: tropes, structures and subgenres in reader jargon (found family, unreliable narrator, locked room, epistolary, dystopian…), independent of personality.

Success: the owner opens the shelf to decide what to read next and the reasoning on each book makes sense to them.

## Positioning

Scoring is not done inside the app. The app exposes an MCP server; the owner's coding agent (T3 Code) orchestrates a council of models on the owner's own subscriptions (e.g. Claude and GPT judges), aggregates their scores and writes them back. The app stores evidence, scores, judge provenance and explanations.

Questions about the library work the same way. The owner asks in T3 Code; the agent reads the whole shelf over MCP (books, fit, reasons, tags, lists, boards) and answers from it. An answer the owner wants to keep is written back as a list, so it lands in the app as books, not as chat.

## Operating Context

- Desktop browser first; phone use for quick adds and browsing.
- Adding a book: search by title/author/ISBN (Open Library, Google Books), pick the edition, cover is stored.
- Judging happens asynchronously: new books show as "awaiting council" until the council runs from T3 Code.

## Capabilities and Constraints

- Wishlist only (no reading status, no ratings for now).
- Lists: user-named collections; a book may be in several lists.
- Whiteboards: free-form canvases where books (and possibly notes) are placed and arranged.
- Private: single-owner login. MCP endpoint protected by a secret token.
- Fiction and non-fiction are two shelves. Each book is filed as one or the other (guessed from the catalogue, correctable in the book editor) and judged on its own rubric. The owner never weighs a novel against a non-fiction book, so the shelf, Next, the filters and Compare show one kind at a time; lists and boards may hold both.
- The personality-fit rubric is designed to extend later to screen media and others (shared core + medium modules).
- Open decisions: notes/labels on whiteboards, export.

## Brand Commitments

Working name "shelf". Reference for feel named by the owner: mymind's browser-extension saves (rich, calm, visual cards). Books should look like books.

## Demo data

Do not fabricate scores in the UI. Demo data must be labelled as sample data.

## Product Principles

1. The book is the hero: covers and objects first, chrome recedes.
2. Every judgement shows its reasoning and evidence; unknown is shown as unknown.
3. Personal, not social: no counts, no gamification, no sharing affordances.
4. Spatial thinking is first-class: arranging books on a board is as important as listing them.
