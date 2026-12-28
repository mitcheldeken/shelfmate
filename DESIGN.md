---
name: shelf
description: A private, calm bookshelf where every wishlist book sits as a physical object on a tint of its own cover.
colors:
  ink: "#22201c"
  cream-ground: "#f4efe6"
  paper: "#fffcf7"
  paper-warm: "#f8f2e8"
  sunken: "#ece5d9"
  ink-soft: "#4a453d"
  muted: "#6b6458"
  line: "#e4dbcc"
  line-strong: "#cfc4b2"
  pro: "#2f6b45"
  pro-bg: "#e3eee3"
  con: "#a2412f"
  con-bg: "#f6e3dc"
  warn: "#8a5a12"
  warn-bg: "#f6e9cf"
  dark-ground: "#191714"
  dark-paper: "#23201c"
  dark-paper-warm: "#2a2622"
  dark-sunken: "#141210"
  dark-ink: "#f1ebe0"
  dark-ink-soft: "#d6cebf"
  dark-muted: "#a69d8f"
  dark-line: "#37322c"
  dark-line-strong: "#4a443c"
  dark-pro: "#85c79f"
  dark-pro-bg: "#1f3326"
  dark-con: "#f0a08c"
  dark-con-bg: "#3a221c"
  dark-warn: "#e8c070"
  dark-warn-bg: "#3a2e17"
  zone-lake: "#3d7a9c"
  zone-rust: "#b0562b"
  zone-violet: "#6b4fa0"
  zone-moss: "#5c7f4a"
  zone-rose: "#a8455f"
  zone-ochre: "#b8902a"
  zone-teal: "#2f7d78"
  zone-umber: "#7a6a58"
typography:
  display:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "26px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "-0.02em"
    fontFeature: "\"ss01\", \"cv11\""
  headline:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "22px"
    fontWeight: 600
    lineHeight: 1.15
    letterSpacing: "-0.01em"
    fontFeature: "\"ss01\", \"cv11\""
  title:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "15px"
    fontWeight: 600
    lineHeight: 1.375
    fontFeature: "\"ss01\", \"cv11\""
  body:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "13.5px"
    fontWeight: 400
    lineHeight: 1.5
    fontFeature: "\"ss01\", \"cv11\""
  meta:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12.5px"
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: "\"ss01\", \"cv11\""
  label:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "12px"
    fontWeight: 500
    lineHeight: 1.33
    fontFeature: "\"ss01\", \"cv11\""
  dock-label:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "10.5px"
    fontWeight: 500
    lineHeight: 1
    letterSpacing: "-0.01em"
    fontFeature: "\"ss01\", \"cv11\""
  touch-field:
    fontFamily: "Geist Variable, ui-sans-serif, system-ui, sans-serif"
    fontSize: "16px"
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: "\"ss01\", \"cv11\""
rounded:
  cover: "2px 5px 5px 2px"
  control: "10px"
  stage: "12px"
  note: "14px"
  float: "16px"
  card: "18px"
  tile: "20px"
  sheet: "22px"
  pill: "9999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "12px"
  lg: "16px"
  xl: "20px"
  2xl: "24px"
  3xl: "32px"
components:
  button-primary:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.cream-ground}"
    typography: "{typography.body}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "40px"
  button-secondary:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "40px"
  button-quiet-danger-hover:
    backgroundColor: "{colors.con-bg}"
    textColor: "{colors.con}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
  tab:
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.pill}"
    padding: "6px 14px"
  tab-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.cream-ground}"
    rounded: "{rounded.pill}"
    padding: "6px 14px"
  search-pill:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.muted}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "40px"
  input:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 16px"
    height: "40px"
  tag-chip:
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
  band-strong:
    backgroundColor: "{colors.pro-bg}"
    textColor: "{colors.pro}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "2px 10px"
  band-weak:
    backgroundColor: "{colors.con-bg}"
    textColor: "{colors.con}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "2px 10px"
  band-mixed:
    backgroundColor: "{colors.sunken}"
    textColor: "{colors.ink-soft}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "2px 10px"
  band-awaiting:
    backgroundColor: "{colors.warn-bg}"
    textColor: "{colors.warn}"
    typography: "{typography.label}"
    rounded: "{rounded.pill}"
    padding: "2px 10px"
  book-card:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.card}"
    padding: "12px"
  book-sheet:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.sheet}"
    width: "460px"
  popover:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.float}"
    padding: "6px"
  board-toolbar:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.float}"
    padding: "6px"
  board-note:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.note}"
    padding: "14px"
  dock:
    backgroundColor: "{colors.paper}"
    rounded: "{rounded.pill}"
    padding: "4px"
    height: "60px"
  dock-tab-active:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.cream-ground}"
    typography: "{typography.dock-label}"
    rounded: "{rounded.pill}"
  sort-pill:
    backgroundColor: "{colors.paper}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "0 10px 0 12px"
    height: "28px"
---

# Design System: shelf

## Overview

**Creative North Star: "The Reading Room Shelf"**

shelf is a quiet cream room where the books are the only loud thing in it. The ground is warm off-white paper (charcoal at night), chrome is Geist in near-black warm ink, and every saturated colour on screen arrives through a book cover or through a colour the owner chose for a list or board zone. Each book renders as a physical object (a closed hardcover: spine shading, a board lip, a real cast shadow) seated on a soft tint of its own cover colour, so the masonry reads as a wall of objects rather than a table of thumbnails.

Density is calm, not sparse: a 2 to 6 column masonry of generous paper cards, a right-hand detail sheet that slides in over the shelf, and a whiteboard that borrows the desk grammar of a light grid canvas, translucent coloured territories, white notes, and floating toolbars. Judgement is shown with a deliberately small vocabulary: green for "for", red for "against", amber for "waiting / split", and dashed outlines for "unknown". Nothing else in the chrome carries meaning through colour.

The 3D book object (cover treatment, board lip, shadow, hover lift, tilt in the sheet) is the system's signature and is still changing: the values recorded here describe the state on 2026-11-17, not a frozen spec.

**Key Characteristics:**
- Cream paper ground with warm-tinted shadows; warm charcoal in dark mode with the same structure.
- Books carry the saturated colour; chrome stays ink, paper and line.
- Cover-tinted stages: every book sits on its own cover colour mixed 20% (24% dark) into warm paper.
- Pills everywhere for controls; soft rounded rectangles for surfaces.
- Ink-black is both the primary action colour and the one selection outline.
- For / against / unknown is a fixed semantic triad, never decoration.

## Colors

A warm neutral paper-and-ink palette with one semantic triad and a shared eight-hue palette reserved for owner-assigned identity.

### Primary
- **Warm Ink** (ink): body text, primary pill buttons, the active nav tab, the selection outline (2px) and focus ring. In dark mode it inverts to **Bone Ink** (dark-ink) and the primary button becomes bone on charcoal.

### Neutral
- **Cream Ground** (cream-ground): the page and board canvas background; also the text colour on ink buttons.
- **Paper** (paper): cards, sheet, popovers, toolbars, notes, the search pill.
- **Warm Paper** (paper-warm): the base the cover tint mixes into; hover fill for rows and toolbar buttons; inset inputs inside popovers.
- **Sunken Paper** (sunken): empty score-bar tracks, neutral fit pills, cover placeholders.
- **Soft Ink** (ink-soft): secondary text, tab labels, chip text, icon buttons.
- **Muted Ink** (muted): metadata, counts, placeholders, helper copy.
- **Hairline** (line) and **Firm Hairline** (line-strong): 1px rings on pills and floating surfaces, dividers; the firm variant on hover and for dashed "unknown" segments.
- **Night set** (dark-ground, dark-paper, dark-paper-warm, dark-sunken, dark-ink-soft, dark-muted, dark-line, dark-line-strong): the same roles at night. Dark mode follows the OS unless the owner pins light or dark.

### Semantic (for / against / waiting)
- **For Green** (pro on pro-bg): "For" reasons, fit grades of 60 and up (Strong from 75; Promising, 60-74, at 60% background).
- **Against Red** (con on con-bg): "Against" reasons, fit grades under 40 (Weak), harm warning, destructive hover.
- **Waiting Amber** (warn on warn-bg): "Awaiting council" and "Scoring" pills, the evidence panel, and the "split" marker when judges disagree by 2+.

### Identity palette (lists and board zones)
- **Lake, Rust, Violet, Moss, Rose, Ochre, Teal, Umber** (zone-lake … zone-umber): mid-tone hues readable as translucent fills in both themes. Used only for list swatches (12px squares) and board zones. A zone fills at 15% of its hue, rings at 48% (1.5px inset), and titles its name in its hue mixed 72% into ink.

### Named Rules
**The Covers Carry Colour Rule.** Saturated colour in the interface comes from book covers or from an owner-chosen identity colour. Chrome is ink, paper and hairline.

**The Fixed Triad Rule.** Green means "for", red means "against", amber means "waiting or disputed". These hues are never used for decoration, branding or generic success/error toasts that mean something else.

**The One Outline Rule.** Selection is a 2px ink outline (offset 2-4px), on cards, zones, notes and board books alike. No coloured selection states.

## Typography

**Display Font:** Geist Variable (with ui-sans-serif, system-ui)
**Body Font:** Geist Variable
**Label/Mono Font:** none distinct; numbers use tabular figures where they count or align.

**Character:** One neutral, slightly technical grotesk set small and precise, with stylistic sets ss01 and cv11 on globally, so the covers can do all the typographic shouting.

### Hierarchy
- **Display** (600, 26px, -0.02em): page titles (Lists, Boards, Your profile). Empty-state title runs at 24px.
- **Headline** (600, 22px, 1.15, -0.01em): book title in the detail sheet.
- **Title** (600, 14.5-15px, snug): book titles on cards, list and board tile names, zone titles. Section titles inside the sheet are 13px semibold ink.
- **Body** (400, 13.5-14px, 1.5): sheet reasons, feature names, description (14px relaxed, max 65ch), notes (14px relaxed), controls (13-14px).
- **Meta** (400, 12.5px): authors and year, helper text, sources; in muted ink. Book meta lines ("Author · 1965 · 400 pp") are a Byline: when a line is too narrow, a part moves down whole and its dot is clipped off the line start, so a wrap never strands a dot or splits on one. On a two-up phone card this usually reads author, then year beneath.
- **Label** (500, 12px): fit pills (the grade in tabular figures); tag chips at 11.5-12.5px regular.
- **Grade** (600, 26px, -0.02em, tabular): the fit grade in the detail sheet, in ink, with no "/ 100" beside it; the fit ruler below gives it its scale. It borrows the Display size and is the only large number in the app.
- **Scale label** (400, 11px, muted): band names and the "50" on the fit ruler.
- **Wordmark** (600, 19px, -0.03em): "shelf" beside the bookshelf mark only.
- **Dock label** (500, 10.5px, -0.01em): tab names in the phone dock, under a 20px icon. The waiting badge on Council is 10px semibold tabular.
- **Touch field** (400, 16px): every input, select and textarea on a coarse pointer, whatever its desk size. Below 16px iOS zooms the page into a focused field.

### Named Rules
**The Sentence Case Rule.** Interface text is sentence case at normal tracking. The only uppercase tracked text is the author line on a generated blank cover, because that imitates a printed book jacket, not UI.

**The Tabular Count Rule.** Counts, percentages and zoom levels use tabular figures and sit at reduced opacity or muted ink beside their label.

## Layout

The shell has two shapes, switched by the `compact` / `roomy` variant pair in `src/styles.css`. **Compact** means a phone: narrower than 768px, or shorter than 501px on a coarse pointer (a phone in landscape). **Roomy** is its exact complement.

- **Roomy (desk and tablet):** a sticky 68px top bar on a blurred cream ground (85% opacity): mark and wordmark left, a pill search up to 520px wide in the centre (opens the command palette, also ⌘K), pill tabs and three icon buttons right. Below 1024px the tabs drop to a horizontally scrolling second row.
- **Compact (phone):** a 56px top bar with only the mark, wordmark, theme and settings, which scrolls away with the page. In Settings the Save pill floats just above the dock only while there are unsaved changes (and briefly after saving); otherwise it sits at the end of the form, and Export and Sign out sit at the end of the page. Navigation and search move into the **Dock**, a floating bar at the bottom in thumb reach (see Navigation). Pages end with `--page-end` of padding (dock height plus 40px) so the last row clears it. Everything that floats respects `env(safe-area-inset-*)`, and flow content is inset from the notch in landscape.

The library is a measured masonry that places each card in the shortest column, keeping rank order readable left to right: 2 columns under 640px, 3 under 900px, 4 under 1200px, 5 under 1500px, 6 above. Column and card gaps are 12px under 640px, 16px from 640px, 20px from 768px. The content width is capped at 1680px for the library and 1280px for list and board indexes (1180px for settings), with 16px side padding (32px from 768px) and 96px bottom padding.

The book detail sheet floats on the right at 460px, 76px from the top and 12px from the other edges (12px from the top too on a landscape phone, where the top bar does not stick). On a short landscape screen the header tightens (64px cover, 19px title) so "Fit for you" starts in the first view. Below 768px it becomes a bottom sheet up to 92dvh with only its top corners rounded: it rises from the bottom edge, dims the page 25%, locks the page scroll, carries a 36×5px grabber, and closes when pulled down from the top of its scroll (past 30% of its height or 140px, or on a quick flick).

**Next** (`/next`) is a ranked single column of scored books for the owner's profile: cover, grade pill and band, the strongest reason, the main reservation and the evidence gaps in muted text, ten at a time. **Compare** (`/compare?a=&b=`) puts two books side by side (stacked on a phone): a one-sentence verdict, both grades on rulers, then the features that differ most for this profile with each side's score bar and evidence. Both withhold evidence the judges marked as a spoiler. Under each grade in the detail sheet a quiet row asks "Does this grade feel right?" (too high / about right / too low) and can open per-reason disputes; suggestions built from it appear on the Profile page with Apply and Dismiss.

The whiteboard fills the viewport under the top bar: a 232px shelf tray on the left, and a pan/zoom grid canvas with floating toolbars (board title top-left, selection inspector top-right at 248px, tools bottom-centre). On a phone the board is the whole screen: the top bar and dock step aside, and the board title bar spans the width (a long name ends in an ellipsis) and gains a search button (add a book to this board). See Whiteboard for the phone tray and inspector.

Spacing follows a 4px base, commonly 4, 8, 12, 16, 20, 24 and 32px. Sheet sections are separated by 28px.

## Elevation & Depth

A soft, lifted system. Paper surfaces float on the cream ground with warm brown-tinted shadows (dark mode swaps to near-black shadows); there are no borders on cards. Floating surfaces add a 1px hairline ring. The book object carries its own heavier, neutral-black shadow so it reads as a physical thing sitting above the paper.

### Shadow Vocabulary
- **Card** (`0 1px 2px rgb(60 45 25 / 0.05), 0 10px 26px -14px rgb(60 45 25 / 0.22)`): book cards, tiles, the search pill, notes, the board title bar, the active filter pill.
- **Pop** (`0 2px 6px rgb(60 45 25 / 0.08), 0 24px 60px -20px rgb(60 45 25 / 0.35)`): the detail sheet, command palette, popovers, the board inspector and tool bar.
- **Book** (still changing; see Components): three-layer neutral shadow under each cover, falling further for books with more pages and deepening on hover.

### Named Rules
**The Warm Shadow Rule.** Interface shadows are tinted warm brown (rgb 60 45 25) in light mode and are always soft and blurred. Only the book object uses a neutral black shadow.

## Shapes

Rounded, soft and paper-like, with two families. Controls are full pills: buttons, tabs, search, inputs, chips, band labels. Surfaces are generously rounded rectangles that grow with their size: 10px for toolbar buttons and inline inputs, 12px for the cover stage inside a card, 14px for notes, 16px for floating toolbars and popovers, 18px for book cards, 20px for list and board tiles, 22px for the sheet, the command palette and board zones. Books themselves are nearly square, with a 2px spine edge and 5px fore-edge corners. List swatches are 3px-rounded 12px squares; colour pickers are 6px-rounded.

## Components

### Buttons
Ink pills that read as confident but small.
- **Shape:** full pill, 40px tall in page headers, 32px (6px × 14px padding) inside the sheet.
- **Primary:** ink background, cream text, 14px medium. Hover dims to 90% opacity where present.
- **Secondary:** paper with a hairline ring that firms on hover.
- **Quiet / destructive:** text-only muted pill; on hover it fills against-red background with against-red text (Remove, Delete board).
- **Icon buttons:** 8px padding, soft-ink icon (17px), paper fill on hover.

### Chips
- **Tag chip:** hairline-bordered pill, soft ink, 11.5-12.5px. In the sheet, tags sit on warm paper with a hairline ring and link to a filtered shelf.
- **Filter pill:** text-only; selected becomes a paper pill with the card shadow and a firm ring. 28px tall, 34px on touch.
- **Filter rails (phones):** on any phone (compact, landscape included) the band filters and the top tags each become one horizontally scrolling rail that runs to the screen edge and fades out over its last 28px, so a clipped chip reads as "more". Desk screens wrap them.
- **Sort pill:** a paper pill (sort icon, current order, chevron) laid over a transparent native select, so phones get their own picker. It shows "Best fit / Recent / Title" under 640px and the full option name above.
- **Fit pill:** 12px medium on the semantic background (see Colors). A graded book shows only its grade, 0 to 100, in tabular figures; the band name (Strong 75+, Promising 60-74, Mixed 40-59, Weak under 40) picks the colour and sits in the tooltip and the accessible name. A book without a grade shows its status in words: "Not enough evidence" on sunken paper, "Awaiting council" and "Scoring" on amber. The shelf filters keep the band names, with the grade range as tooltip.

### Cards / Containers
- **Book card:** paper, 18px corners, 12px padding (8px under 640px), card shadow, no border. A cover-tinted stage (12px corners, padding 14% top, 17% sides, 12% bottom) holds the book; below it the title, meta line, fit pill and up to two tags. Two-up on a phone the card is about 160px wide, so the tags stay in the sheet and the card ends at the fit pill. Selected: 2px ink outline at 3px offset. Hover lifts the book, not the card, and only where hover exists; on touch the card presses in to 98.5%.
- **List tile:** paper, 20px corners, a 200px cover-tinted stage with up to four books fanned and overlapped (rotations from -5° to 6°), then swatch, name (up to two lines) and tabular count. On a list's own page the name is the title; on a phone it wraps instead of scrolling inside its field.
- **Board tile:** paper, 20px corners, a 150px grid-canvas preview whose grid gently scales on hover.

### Inputs / Fields
- **Style:** paper pill, hairline ring, 40px tall, 14px text; inside floating surfaces they become warm-paper fields at 10px corners.
- **Focus:** ring becomes ink (inline inputs), or the global 2px ink focus outline at 2px offset.

### Navigation
- **Shelf switch (fiction / non-fiction):** the two shelves named side by side, the one in view in ink and the other in muted ink, each followed by its count in small tabular figures. On the shelf it is the page title (26px semibold; the shelf in view is the `h1`, the other a button). On Next and on a list that holds both kinds it is a quieter pair (15px medium) on the title's baseline or above the filters. No pill, no track: it is a title you can change, not a filter, and it sits above the filter pills to show that everything below belongs to it. It appears only when both shelves hold books. The choice is one for the whole app and is remembered on the device; switching drops the band and tag filters, which belong to the other shelf.
- **Tabs:** 13.5px pills; active is ink on cream, inactive is soft ink with a paper hover fill. The Council tab carries its waiting count after a middle dot.
- **Dock (phones):** a 60px paper capsule (85% with a blur, hairline ring, pop shadow) holding the five tabs as icon-over-label cells, and beside it a 60px round paper search button. The active tab is an ink capsule, the same rule as the desk tabs. A cell is about 55px on a 375px phone, so the dock labels the shelf tab "Shelf"; the desk tab keeps "Everything". Council shows its waiting count as a 10px amber badge on the icon (amber = waiting). The dock fades down and goes inert while a book sheet is open.
- **Command palette:** 620px paper panel, 22px corners, pop shadow, over a 25% black scrim with 2px blur; a 56px search row, rows with small book thumbnails (2px/4px corners) on warm-paper hover. On a phone it is a full-screen paper view with a Done button in the search row, and the "Adds to …" target on its own line beneath.

### Book Detail Sheet
Paper, 22px corners, pop shadow, slides in from the right (24px, 320ms). The top is a cover-tinted stage with a tilted book (112px column) beside a 22px title. The title column runs the full width; its top padding clears the close button, so only a title tall enough to reach the button grows the header. Then an action row (Add to list, Remove), and sections: Fit for you (the grade at 26px, the band name as a pill beside it, the fit ruler, the coverage line beneath, then For/Against rows with a 64px label column), Book-space tags, What's in it (feature list with score bars), Description, Sources.

### Score Bar
Four 22×7px pill segments, 3px apart. Known scores fill ink on sunken track (half scores half-fill); unknown is four empty segments with a dashed firm-hairline outline. Judge disagreement of 2+ adds an amber "split" word.

### Fit Ruler
Shows where a grade sits, in the detail sheet only. Four 7px pill segments, 3px apart and drawn to scale, one per band: Weak in against-red mixed 28% into paper, Mixed in firm hairline, Promising and Strong in for-green mixed 28% and 54% into paper. Band names sit centred above their segment in 11px muted. The grade is a 4×15px ink pill with a 2px paper ring. A single 4px tick and a "50" under the track mark a book that is ordinary on everything the profile weighs. The ruler replaced a "/ 100" label, which read as a percentage; neither end is a grade a real book gets. A book without a grade has no ruler.

### The Book Object (signature, still changing)
A cover image rendered as a closed hardcover: spine shading as a horizontal gradient band down the left 10%, a faint diagonal sheen, a hairline lip of back board in a darkened cover colour on the right and bottom, 2px/5px corners, and a three-layer black shadow. No paper shows at any size: the page block was dropped because the same cream strip on every book in a wall read as repetition. Page count still shows, as shadow depth: the two soft shadow layers fall further for thicker books (350 pages is the default; the range runs from about 180 to 585). On card hover it lifts 1% and rotates -0.4° over 320ms; in the sheet it tilts in perspective (rotateY -10°). A cover without an image renders as a blank cloth book in its cover colour with title and an uppercase author line. Its dominant colour is sampled once from the cover and stored, and feeds the stage tint. Treat all values here as the current state; the book-effect thread owns them.

### Whiteboard
- **Canvas:** cream ground with a grid of 1px lines at 7% ink (6% bone in dark), sized to the snap step and moving with pan and zoom.
- **Zones:** 22px-rounded translucent territories in an identity colour, titled in 15px semibold. A zone can link to a list; books dropped in are added to it, and books inside move with the zone.
- **Notes:** white paper cards, 14px corners, card shadow, 14px relaxed text.
- **Books on the board:** the book object with a 12px medium title below; selecting shows the fit pill and an Open link.
- **Toolbars:** paper, 16px corners, hairline ring, pop shadow; tool buttons are 36px tall (40px on touch), 11px corners, ink fill when active. On touch the zoom stepper buttons drop out: two fingers pinch-zoom and pan around their midpoint, one finger pans the canvas or drags an item, and a pinch starting mid-drag puts the item back.
- **Phone tray (shelf strip):** in portrait, a floating paper panel above the tools: title, a filter field and a close button, then a horizontally scrolling row of 58px books. Tap a book to place it in the middle of the view. A landscape phone keeps the 232px side tray, which suits its shape. On any phone the tray starts closed.
- **Phone inspector:** on any phone, a floating panel above the tools (full width, capped at 440px) that replaces in-place editing and the tiny world-space controls. A book shows its title, fit pill, "Open book" and "Take off board"; a note gets a 16px text field; a zone gets its name, the eight swatches at 32px and the linked-list select. While something is selected the inspector takes that space and the shelf strip waits. Touches on board items cancel the browser's follow-up click, so a tap never lands on the panel that just appeared under the finger.
- **Zone grip:** sized in screen pixels (36px hit, 16px mark) at every zoom.

## Do's and Don'ts

### Do:
- **Do** let book covers and owner-chosen identity colours carry all saturated colour; keep chrome in ink, paper and hairline.
- **Do** seat every book on a stage tinted with its own cover colour (mixed 20% into warm paper, 24% in dark mode).
- **Do** use the 2px ink outline for any selected object, with a 2-4px offset.
- **Do** use the card shadow for resting surfaces and the pop shadow for anything that floats over content.
- **Do** show unknown as unknown: dashed outlines and plain-language "no evidence either way", never a zero.
- **Do** keep controls as pills and surfaces as rounded rectangles from the recorded radius tiers.
- **Do** define every colour in both the light and dark sets; dark mode keeps cover tints but deepens the mix.
- **Do** honour reduced motion; the system collapses all transitions and animations to 1ms.
- **Do** leave room inside anything that clips (a scrolling rail or list, a rounded card with overflow hidden, a mask) for what paints outside its children: rings, shadows, selection outlines and the 4px focus ring. Pad the clipper and cancel the padding with a negative margin; rows that fill a clipped list draw their focus ring inside (negative outline offset) and share the list's corner radius. A popover that opens inside a scrolling panel scrolls itself into view and caps its height to the screen.
- **Do** treat the phone as a first-class surface: thumb-reach navigation, 40px touch targets on coarse pointers, 16px fields, safe-area insets on everything that floats, and a pressed state wherever desk screens rely on hover.

### Don't:
- **Don't** use green, red or amber for anything other than for, against and waiting or disputed.
- **Don't** render books as flat thumbnails in a table or a dense grid of tiny covers.
- **Don't** add counts, streaks, likes or sharing affordances; the shelf is personal.
- **Don't** put fiction and non-fiction in one ranked pool, one filter count or one comparison. They are judged on different rubrics; every pooled view shows one shelf at a time.
- **Don't** introduce a second typeface or uppercase tracked labels in the interface; the uppercase author line belongs to the blank book cover only.
- **Don't** put borders on cards; separation comes from paper on cream and the warm card shadow.
- **Don't** use identity-palette hues as accents on buttons, tabs or text.
