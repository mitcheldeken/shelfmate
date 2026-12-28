// Fiction or non-fiction, guessed from catalogue subjects, Google Books categories and the Wikipedia
// lead. A guess only: the owner can set the medium by hand, which locks it.
import type { Medium } from "./rubric";

/** Google Books top-level categories that are always non-fiction. */
const NONFICTION_CATEGORY =
  /^(biography & autobiography|science|history|self-help|business & economics|psychology|philosophy|true crime|travel|nature|social science|political science|health & fitness|religion|cooking|education|technology & engineering|mathematics|computers|medical|family & relationships|sports & recreation|body, mind & spirit|language arts & disciplines|literary criticism|law|architecture|music|art|design|games & activities|gardening|house & home|pets|photography|reference|transportation|crafts & hobbies|antiques & collectibles|study aids)\b/i;

/** A BISAC trade heading as catalogues copy it into subjects: capitals, then " / ". FICTION headings are caught as fiction first. */
const BISAC_HEADING = /^[A-Z][A-Z &,'-]{2,} \/ /;
/** From this many subjects on, a list without any fiction mark counts as a sign of non-fiction. */
const LONG_SUBJECT_LIST = 8;

const FICTION_MARK = /(^|[^-\w])(fiction|novels?|novella|short stories|fantasy|science fiction|graphic novels?|comics)\b/i;
const NONFICTION_MARK = /\b(non-?fiction|biography|biographies|autobiography|memoirs?|self-help|essays|popular works|juvenile literature|textbooks?|handbooks?|manuals?)\b/i;

export type MediumGuess = { medium: Medium; points: { fiction: number; nonfiction: number }; why: string[] };

/**
 * Weigh the signals. Fiction marks dominate subject lists (a novel's subjects often name history or
 * places), so non-fiction needs an explicit mark or a clear lead to win. Returns null when the margin
 * is too small to act on.
 */
export function guessMedium(input: { subjects?: string[]; categories?: string[]; lead?: string }): MediumGuess | null {
  let fiction = 0;
  let nonfiction = 0;
  const why: string[] = [];
  const subjects = input.subjects ?? [];
  for (const raw of [...subjects, ...(input.categories ?? [])]) {
    const s = raw.trim();
    if (/non-?fiction/i.test(s)) {
      nonfiction += 3;
      why.push(`"${s}"`);
    } else if (FICTION_MARK.test(s)) {
      fiction += 3;
      why.push(`"${s}"`);
    } else if (NONFICTION_MARK.test(s)) {
      nonfiction += 2;
      why.push(`"${s}"`);
    } else if (BISAC_HEADING.test(s) || ((input.categories ?? []).includes(raw) && NONFICTION_CATEGORY.test(s))) {
      // A trade heading ("BUSINESS & ECONOMICS / Time Management") that is not FICTION is non-fiction.
      nonfiction += 2;
      why.push(`"${s}"`);
    }
  }
  // A catalogue files a novel under "Fiction" almost without exception. A long subject list that never
  // says so (Post-traumatic stress disorder, Therapy, Neurology, …) is a list of topics.
  if (subjects.length >= LONG_SUBJECT_LIST && fiction === 0) {
    nonfiction += 2;
    why.push(`${subjects.length} subjects, none of them fiction`);
  }
  const lead = input.lead?.slice(0, 400).toLowerCase() ?? "";
  // Non-fiction first: "a non-fiction novel" (In Cold Blood) is non-fiction.
  if (/\bis an? (\d{4} )?([\w-]+ ){0,3}(non-?fiction|memoir|biography|autobiography|essay|book of essays|history|work of (popular )?science)\b/.test(lead)) {
    nonfiction += 4;
    why.push("Wikipedia calls it non-fiction");
  } else if (/\bis an? (\d{4} )?([\w-]+ ){0,3}(novel|novella|short story collection|collection of (\w+ ){0,5}short stories)\b/.test(lead)) {
    fiction += 4;
    why.push("Wikipedia calls it a novel");
  } else if (/\bis an? (\d{4} )?book (by|about|written|on)\b/.test(lead)) {
    // Wikipedia opens a novel with "novel". Plain "is a 2014 book by" is how it opens non-fiction.
    nonfiction += 2;
    why.push("Wikipedia calls it a book, not a novel");
  }
  const margin = Math.abs(fiction - nonfiction);
  if (margin < 2) return null;
  return { medium: fiction > nonfiction ? "fiction_book" : "nonfiction_book", points: { fiction, nonfiction }, why };
}
