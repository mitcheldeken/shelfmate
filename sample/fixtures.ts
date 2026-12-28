/**
 * Invented data for sample mode. The books are real; the reader, the scores and the judges are not, and no model
 * produced any of it. Never copy a real reader's profile, library, notes or scores in here.
 */
import type { Id } from "../convex/_generated/dataModel";
import type { BookDetail } from "../src/lib/data";
import type { FunctionReturnType } from "convex/server";
import type { api } from "../convex/_generated/api";
import { layOutLists } from "../shared/boardLayout";
import { aggregateJudgements, type Judgement } from "../shared/council";
import type { Profile } from "../shared/fit";
import { rubricFor, rubricVersionFor, type Medium } from "../shared/rubric";

/** An invented reader. */
export const profile: Profile = { mbti: "ESFJ", enneagram: 1, wing: 2, harmTolerance: 2 };

const JUDGES = ["sample-judge-a", "sample-judge-b"] as const;
const DAY = 24 * 3600_000;
const START = Date.UTC(2026, 9, 1);

type Seed = {
  id: string;
  title: string;
  subtitle?: string;
  author: string;
  year: number;
  pages: number;
  color: string;
  medium?: Medium;
  wiki: string;
  description?: string;
  /** Judge A's scores in rubric order, grouped in fours; "-" is no evidence. */
  a?: string;
  /** Where judge B differs from judge A. Absent on a book only one judge has seen. */
  b?: Record<string, number | null>;
  tags?: string[];
  /** One line of evidence per feature. The number of the source it cites, 1 (lead) unless it starts with "2|" (plot) or "m|" (memory). */
  why?: Record<string, string>;
};

const SEEDS: Seed[] = [
  {
    id: "station-eleven", title: "Station Eleven", author: "Emily St. John Mandel", year: 2014, pages: 333, color: "#2f5d73", wiki: "Station_Eleven",
    description: "An actor dies on stage during King Lear on the night a deadly flu reaches Toronto. Twenty years later a company of actors and musicians walks between the settlements around the Great Lakes, performing Shakespeare for the people who are left.",
    a: "2232 2321 0214 2123 3212 1212 12",
    b: { bleakness: 2, moral_contest: 0, mastery: 2, close_bonds: 2, factual: 1, closure: 3 },
    tags: ["post-apocalyptic", "nonlinear", "multi-pov", "found-family", "literary-sf", "standalone"],
    why: {
      reality_departure: "The collapse is a flu, and little else departs from the ordinary world",
      exploration: "The company walks a circuit of towns it already knows",
      romance: "Love affairs belong to the chapters before the flu and stay in the margins",
      collective: "The Travelling Symphony lives, argues and decides as one company, moving between small settlements that each run themselves",
      warmth: "2|The musicians and actors share food, watch over the young, and keep performing because survival is not enough",
      existential: "Asks what a life was for once the world that gave it meaning has gone",
      formal_experiment: "2|Moves between the years before and after the flu, following several people linked to one actor",
      convention: "Uses the collapse setting but skips most of the usual survival plot",
      close_bonds: "2|Friendships matter, but no single relationship drives the story",
      moral_contest: "2|The prophet's rule over his town is plainly wrong; the book gives it little defence",
      bleakness: "Almost everyone has died, and the older characters keep listing what is lost",
      mastery: "Performance is a craft here, though the plot rarely turns on skill",
    },
  },
  {
    id: "never-let-me-go", title: "Never Let Me Go", author: "Kazuo Ishiguro", year: 2005, pages: 288, color: "#8a5a3c", wiki: "Never_Let_Me_Go_(novel)",
    description: "Kathy, now a carer, looks back on her years at Hailsham, an English boarding school where the students were told they were special and were never quite told why.",
    a: "3323 4431 0422 1121 4311 0111 13",
    b: { moral_contest: 2, warmth: 2, emotional_intensity: 2, collective: 3 },
    tags: ["dystopian", "love-triangle", "literary-sf", "philosophical", "standalone"],
    why: {
      ideas: "What people owe to those they use is worked through one small memory at a time",
      existential: "Kathy and her friends try to make a meaning out of lives that others have already planned",
      collective: "2|Hailsham's students share private rules, rumours and collections, and stay a group after they leave",
      close_bonds: "The story is the long, uneven friendship between Kathy, Ruth and Tommy",
      moral_contest: "A society accepts a cruelty because it benefits; the book leaves the reader to argue with it",
      warmth: "2|Small kindnesses between the students, set against guardians who hold back what they know",
      bleakness: "Hardly anyone resists. The calm of the telling makes the loss heavier",
      convention: "Science fiction premise told as a quiet school memoir",
      rootedness: "The students have no family; Hailsham is the only past they own",
      mastery: "Work and skill stay in the background",
      momentum: "2|Told as wandering memory, with few events in the present",
      emotional_intensity: "m|Feeling is held down in a flat, polite voice and seldom spoken",
      inference: "Kathy mentions donors and carers long before she explains them",
      formal_experiment: "One narrator, circling back through time",
      power_status: "Playground status games, with the real power out of sight",
    },
  },
  {
    id: "middlemarch", title: "Middlemarch", author: "George Eliot", year: 1871, pages: 880, color: "#4d5b3c", wiki: "Middlemarch",
    description: "Dorothea Brooke wants to do some good in the world. So does the young doctor Tertius Lydgate. A provincial English town in the years before the Reform Act has its own opinion of both.",
    a: "2113 3332 1424 3232 2220 0100 13",
    b: { romance: 3, rootedness: 4, warmth: 3 },
    tags: ["multi-pov", "doorstopper", "standalone"],
    why: {
      threat: "Reputations are in danger, lives seldom",
      inference: "The narrator explains nearly everything",
      collective: "The whole town is the subject: its gossip, its loyalties and what it does to people who stand out",
      rootedness: "Land, inheritance and family name decide who can do what in the district",
      moral_contest: "2|Dorothea weighs duty to a cold husband against her own judgement, and both sides are argued",
      warmth: "The narrator keeps asking the reader to feel for people who behave badly",
      existential: "Follows people who wanted a large life and have to find worth in a small one",
      close_bonds: "2|Several marriages are followed closely from the inside",
      convention: "Sets up marriage plots and then keeps going past the wedding",
      mastery: "2|Lydgate's fever hospital and medical reforms are treated as real work",
      momentum: "Long stretches of reflection between events",
      exploration: "Hardly leaves the district",
    },
  },
  {
    id: "little-women", title: "Little Women", author: "Louisa May Alcott", year: 1868, pages: 449, color: "#a8455f", wiki: "Little_Women",
    a: "1002 2220 0424 1134 1320 0201 33",
    b: { collective: 3, moral_contest: 3 },
    tags: ["coming-of-age", "slow-burn"],
    why: {
      ideas: "Lessons about conduct more than ideas for their own sake",
      factual: "The Civil War stays in the background, with nothing explained",
      threat: "No danger beyond illness and money",
      mastery: "Jo's writing improves by practice, in the margins of family life",
      warmth: "The March sisters give their Christmas breakfast to a poorer family in the opening chapters",
      collective: "The family works as a small society, with its own newspaper, theatre and club",
      moral_contest: "2|Each sister struggles with one fault, and the book takes the effort seriously",
      close_bonds: "The bonds between four sisters carry every chapter",
      emotional_intensity: "Quarrels, illness and reconciliations are felt openly",
      rootedness: "Home is the centre that every plan is measured against",
      formal_experiment: "Told in order, one episode at a time",
      inference: "The narrator explains what each scene means",
      power_status: "Status is a temptation to be resisted",
      convention: "Domestic episodes, each closing on a lesson",
      existential: "Duty and growing up, more than mortality",
    },
  },
  {
    id: "left-hand-of-darkness", title: "The Left Hand of Darkness", author: "Ursula K. Le Guin", year: 1969, pages: 304, color: "#5a6f8f", wiki: "The_Left_Hand_of_Darkness",
    a: "4333 3334 1313 3222 2212 1244 03",
    b: { warmth: 3, convention: 1 },
    tags: ["first-contact", "political-intrigue", "literary-sf", "philosophical", "survival"],
    why: {
      ideas: "A society without fixed gender is worked out in its politics, kinship and myth",
      romance: "Desire is described mostly as biology",
      moral_contest: "Loyalty to a country and loyalty to people pull apart, and both have a case",
      collective: "2|Genly Ai has to learn how a whole society trusts and refuses trust",
      existential: "Asks what remains of a person when gender is taken out of the picture",
      formal_experiment: "Field reports, myths and diary entries break up the envoy's account",
      convention: "First contact with almost no conflict between species",
      exploration: "An envoy alone on a frozen world he keeps misreading",
      warmth: "Trust grows slowly between two people who began as strangers",
      mastery: "Crossing the ice is planned down to the ration",
      inference: "The envoy misreads what he is told, and the reader has to notice",
    },
  },
  {
    id: "remains-of-the-day", title: "The Remains of the Day", author: "Kazuo Ishiguro", year: 1989, pages: 258, color: "#6b5a43", wiki: "The_Remains_of_the_Day",
    a: "2323 4430 1321 3331 3111 0011 13",
    b: { moral_contest: 4, warmth: 1 },
    tags: ["unreliable-narrator", "frame-narrative", "standalone"],
    why: {
      factual: "The politics of the 1930s come in through dinners at the house",
      moral_contest: "Stevens defends loyalty to an employer whose politics grow hard to defend",
      mastery: "Butlering is described as a discipline with its own standards",
      existential: "A man looks back and asks whether his service was a life",
      rootedness: "Darlington Hall and its traditions shape every memory",
      warmth: "Stevens cannot say a kind thing without retreating into duty",
      collective: "The household staff matters mostly as a machine to be run",
      momentum: "A motoring trip and a great deal of remembering",
      emotional_intensity: "Feeling shows only in what the butler declines to say",
      bleakness: "The chances he missed are visible to everyone but him",
      inference: "Stevens leaves out what matters, and the reader fills it in",
      formal_experiment: "Travel diary entries that keep sliding into the past",
    },
  },
  {
    id: "beloved", title: "Beloved", author: "Toni Morrison", year: 1987, pages: 324, color: "#7d2f2f", wiki: "Beloved_(novel)",
    a: "2344 4440 2423 3142 4403 3120 03",
    b: { warmth: 1, collective: 2, graphic_harm: 3 },
    tags: ["gothic", "nonlinear", "multi-pov"],
    why: {
      mastery: "Skilled work is background to survival",
      momentum: "The present barely moves while the past fills in",
      moral_contest: "2|The house is haunted by an act the community cannot forgive or fully condemn",
      rootedness: "The past is a presence in the house and will not leave",
      formal_experiment: "Memory arrives in fragments, from several voices",
      existential: "What it means to own yourself after slavery",
      emotional_intensity: "Grief and love at full strength for most of the book",
      bleakness: "The harm of slavery reaches every relationship",
      warmth: "Tenderness is real but costly to those who offer it",
      convention: "A ghost story that refuses to behave like one",
      close_bonds: "Sethe and Denver are bound to each other and to 124",
      collective: "The town keeps its distance from the house",
    },
  },
  {
    id: "frankenstein", title: "Frankenstein", author: "Mary Shelley", year: 1818, pages: 280, color: "#3f4a4a", wiki: "Frankenstein",
    a: "3223 3341 1311 2211 4303 1223 23",
    b: { warmth: 1, mastery: 1 },
    tags: ["gothic", "frame-narrative", "philosophical", "standalone"],
    why: {
      ideas: "What a maker owes to what he makes runs through the whole argument",
      reality_departure: "One impossible experiment in an otherwise ordinary world",
      moral_contest: "Maker and creature each make a case against the other, and neither is dismissed",
      existential: "A made being asks why he exists and who owes him care",
      warmth: "Kindness appears mostly as something refused",
      collective: "Both leading figures are cut off from any group",
      bleakness: "Each attempt at repair costs another life",
      formal_experiment: "Letters hold a confession, which holds the creature's own story",
      emotional_intensity: "Remorse and rage are spoken at full pitch",
      rootedness: "Victor leaves home early and keeps his family at a distance",
    },
  },
  {
    id: "nineteen-eighty-four", title: "Nineteen Eighty-Four", author: "George Orwell", year: 1949, pages: 328, color: "#8c3b2a", wiki: "Nineteen_Eighty-Four",
    a: "4222 3324 1222 4110 4314 2220 23",
    b: { existential: 2, collective: 3 },
    tags: ["dystopian", "satire", "political-intrigue"],
    why: {
      ideas: "Control of language and of the past is argued out in full",
      warmth: "Trust is dangerous and kindness is nearly extinct",
      bleakness: "The Party has closed off every exit, including the past",
      close_bonds: "2|Winston's affair is an act of resistance before it is a relationship",
      existential: "Whether a private self can survive if truth cannot",
      power_status: "Power for its own sake is the subject",
      convention: "Helped to set the template it now seems to follow",
      moral_contest: "The Party's position is explained at length, never made defensible",
      rootedness: "Family and history have been taken away on purpose",
      formal_experiment: "Includes a book within the book and an essay on Newspeak",
      collective: "Crowds, rallies and informers in place of belonging",
      emotional_intensity: "Fear and hatred at close range",
      threat: "Surveillance is constant",
      mastery: "Winston is good at rewriting the record, and that is the horror of it",
    },
  },
  {
    id: "the-hobbit", title: "The Hobbit", author: "J. R. R. Tolkien", year: 1937, pages: 310, color: "#4f7a4c", wiki: "The_Hobbit",
    a: "0102 1002 0203 2223 1122 1344 34",
    b: { mastery: 1, moral_contest: 1 },
    tags: ["quest", "reluctant-hero", "secondary-world", "dragons"],
    why: {
      reality_departure: "Dwarves, trolls, a dragon and a map of another world",
      ideas: "An adventure told for its own sake, with no argument to make",
      collective: "Thirteen dwarves, a wizard and one unwilling burglar learn to rely on each other",
      warmth: "Told as if to a child at bedtime, with home always in mind",
      moral_contest: "Right and wrong are clear for most of the road",
      existential: "An adventure first; larger questions stay offstage",
      exploration: "There is a new place on nearly every page",
      close_bonds: "Friendship matters, but the road leads",
      emotional_intensity: "Danger is met with good humour",
      bleakness: "Comfort returns after each danger",
      momentum: "One escape leads straight to the next",
      formal_experiment: "Told in order by a chatty narrator",
      convention: "There and back again: a quest in its plainest form",
      inference: "Riddles aside, everything is explained",
    },
  },
  {
    id: "orient-express", title: "Murder on the Orient Express", author: "Agatha Christie", year: 1934, pages: 256, color: "#2c4a7c", wiki: "Murder_on_the_Orient_Express",
    a: "1311 0022 1103 1410 1112 1210 44",
    b: { moral_contest: 3, collective: 2 },
    tags: ["mystery", "genius-protagonist", "standalone"],
    why: {
      moral_contest: "Whether the law and justice ask for the same thing becomes a real question",
      mastery: "Poirot works through every passenger, ticket and timetable",
      inference: "All the clues are given, and hardly any of them means what it seems to",
      collective: "Strangers from several countries are shut in one carriage by the snow",
      existential: "The puzzle leaves no room for it",
      warmth: "Polite, cool and amused",
      close_bonds: "The detective and his suspects stay at a distance",
      emotional_intensity: "Restrained even at the discovery of the body",
      rootedness: "Everyone is in transit",
      convention: "The closed circle of suspects in its standard form",
      power_status: "Class shows in who is believed first",
      bleakness: "An old crime casts a shadow without weighing the book down",
    },
  },
  {
    id: "slaughterhouse-five", title: "Slaughterhouse-Five", author: "Kurt Vonnegut", year: 1969, pages: 215, color: "#b8902a", wiki: "Slaughterhouse-Five",
    a: "3243 2430 2111 1011 4133 2222 02",
    b: { humor: 4, moral_contest: 2, warmth: 2 },
    tags: ["nonlinear", "war-story", "satire", "time-travel"],
    why: {
      factual: "Draws on the bombing of Dresden, seen by a prisoner of war",
      humor: "Deadpan jokes stand beside the worst events in the book",
      ideas: "The Tralfamadorians see all time at once, and the book follows that through",
      existential: "Asks whether free will means anything after Dresden",
      formal_experiment: "Billy Pilgrim lives his life out of order, and so does the book",
      collective: "Prisoners are thrown together and rarely become a group",
      close_bonds: "Billy drifts through marriage and friendship alike",
      warmth: "The sympathy is real and kept under a flat refrain",
      bleakness: "Every death gets the same three words",
      mastery: "Nobody is good at anything that helps",
      rootedness: "Billy belongs nowhere for long",
      convention: "A war novel that apologises for being one",
      emotional_intensity: "Horror told without raising the voice",
      moral_contest: "Condemns the bombing and doubts that condemning helps",
      power_status: "Rank counts for little among prisoners",
    },
  },
  {
    // Judged by one judge so far: the grade is provisional.
    id: "name-of-the-rose", title: "The Name of the Rose", author: "Umberto Eco", year: 1980, pages: 512, color: "#6a3d2e", wiki: "The_Name_of_the_Rose",
    a: "4433 2334 4103 3432 2023 2211 13",
    tags: ["mystery", "labyrinth", "philosophical", "gothic"],
    why: {
      factual: "Fourteenth-century church politics, heresies and books in close detail",
      romance: "A monastery, and a story about books",
      interiority: "Adso reports his thoughts, mostly as scholarship",
      moral_contest: "Friars argue over poverty and heresy, and the arguments are allowed to stand",
      collective: "An abbey with its own ranks, factions and silences",
      mastery: "William reasons from tracks, ink and habits",
      inference: "Clues sit inside books inside a library that hides them",
      existential: "Whether signs point to any order at all",
      rootedness: "The abbey lives by centuries of rule and custom",
      close_bonds: "Master and novice, mostly as a way to think aloud",
      emotional_intensity: "The narrator is an old man, and scholarly about his fear",
      warmth: "William's patience with Adso",
      formal_experiment: "Presented as a found manuscript, divided by the hours of prayer",
    },
  },
  { id: "count-of-monte-cristo", title: "The Count of Monte Cristo", author: "Alexandre Dumas", year: 1846, pages: 1276, color: "#2f7d78", wiki: "The_Count_of_Monte_Cristo" },
  {
    id: "henrietta-lacks", title: "The Immortal Life of Henrietta Lacks", author: "Rebecca Skloot", year: 2010, pages: 381, color: "#a0522d", medium: "nonfiction_book", wiki: "The_Immortal_Life_of_Henrietta_Lacks",
    a: "2121 2243 4303 2233 2312 1201 1034",
    b: { moral_contest: 3, collective: 2 },
    tags: ["biography", "popular-science", "investigative", "health-medicine"],
    why: {
      formal_experiment: "Switches between the 1950s and the author's own reporting",
      practical: "Nothing to apply; it reports",
      moral_contest: "Medical progress is set against a family who were never asked",
      warmth: "The author's patience with Henrietta's daughter Deborah runs through the book",
      close_bonds: "The friendship between reporter and daughter carries the present-day story",
      rootedness: "Traces the family back to a tobacco farm in Clover, Virginia",
      collective: "A family tries to decide together whom to trust",
      narrative: "Told in scenes that alternate between the family and the laboratory",
      convention: "Reporting, biography and science history in one book",
      bleakness: "Poverty and illness follow the family",
    },
  },
  {
    id: "soul-of-a-new-machine", title: "The Soul of a New Machine", author: "Tracy Kidder", year: 1981, pages: 293, color: "#4a4f86", medium: "nonfiction_book", wiki: "The_Soul_of_a_New_Machine",
    a: "2112 2114 3204 3421 1121 0211 2124",
    b: { collective: 3, existential: 2 },
    tags: ["business", "science-tech"],
    why: {
      ideas: "Asks what makes people build things, mostly by showing them at it",
      emotional_intensity: "Tension without much said about it",
      threat: "The worst that can happen is a cancelled project",
      collective: "A young team at Data General signs up for a computer the company half disowns",
      mastery: "Whole chapters follow engineers hunting a single fault",
      narrative: "Reads as a story about people under a deadline",
      warmth: "Respect is shown by handing someone a harder problem",
      moral_contest: "Asks lightly whether the hours are fair",
      existential: "Why people give so much to a machine",
      close_bonds: "Colleagues more than friends",
      power_status: "Two groups compete for the same future",
      convention: "Follows the project from start to launch",
      rootedness: "Set in one basement office",
    },
  },
  {
    id: "thinking-fast-and-slow", title: "Thinking, Fast and Slow", author: "Daniel Kahneman", year: 2011, pages: 499, color: "#7a6a58", medium: "nonfiction_book", wiki: "Thinking,_Fast_and_Slow",
    a: "4001 1114 4101 1201 0010 0100 2241",
    b: { warmth: 2, argument_support: 3 },
    tags: ["psychology", "economics", "big-idea"],
    why: {
      ideas: "Two systems of thought, tested from chapter to chapter",
      practical: "Advice on spotting your own errors, spread through the chapters",
      bleakness: "Mistakes are treated as ordinary",
      factual: "Decades of experiments explained one at a time",
      convention: "Uses the popular psychology format with more caution than most",
      warmth: "Friendly in tone, but the subject is error",
      collective: "Looks at single minds, seldom at groups",
      moral_contest: "Few value questions are left open",
      existential: "Closes in on wellbeing, not meaning",
      narrative: "Experiments one after another, with short anecdotes",
      close_bonds: "The partnership with Amos Tversky appears at the edges",
      emotional_intensity: "Even and measured throughout",
      mastery: "Discusses when expert intuition can be trusted",
      rootedness: "Not a book about place or family",
    },
  },
  {
    id: "sapiens", title: "Sapiens", subtitle: "A Brief History of Humankind", author: "Yuval Noah Harari", year: 2011, pages: 443, color: "#b0562b", medium: "nonfiction_book", wiki: "Sapiens:_A_Brief_History_of_Humankind",
    a: "4012 0233 4004 3121 2121 1312 2022",
    b: { existential: 3, moral_contest: 2 },
    tags: ["big-history", "history", "big-idea", "contrarian"],
    why: {
      rootedness: "Tradition is treated as a shared story more than a home",
      factual: "Fossils, farming, money and empires across the whole of human history",
      momentum: "Covers seventy thousand years at a run",
      collective: "Argues that shared stories let strangers cooperate in large numbers",
      moral_contest: "Asks whether farming and empire were worth what they cost",
      warmth: "Keeps a cool distance from its subject",
      close_bonds: "Individuals hardly appear",
      existential: "Ends on what humans should want to become",
      narrative: "A long argument carried by examples",
      mastery: "Invention matters, inventors do not",
      emotional_intensity: "Provocative more than moving",
      power_status: "Empires, money and hierarchy get a part of their own",
    },
  },
];

function source(i: number, s: Seed) {
  const url = `https://en.wikipedia.org/wiki/${s.wiki}`;
  return [
    { id: "S1", type: "wikipedia_lead", url },
    { id: "S2", type: "wikipedia_plot", url },
  ][i];
}

function judgements(s: Seed, medium: Medium): Judgement[] {
  if (!s.a) return [];
  const digits = s.a.replace(/ /g, "");
  const ids = rubricFor(medium).map((f) => f.id);
  if (digits.length !== ids.length) throw new Error(`${s.id}: ${digits.length} scores for ${ids.length} features`);
  return JUDGES.slice(0, s.b ? 2 : 1).map((judge, j) => ({
    judge,
    rubricVersion: rubricVersionFor(medium),
    identity: "confirmed",
    familiarity: "well_known",
    features: ids.map((id, i) => {
      const [, kind, text] = /^(?:(2|m)\|)?(.*)$/.exec(s.why?.[id] ?? "")!;
      const score = j === 1 && s.b && id in s.b ? s.b[id] : digits[i] === "-" ? null : Number(digits[i]);
      return { id, score, basis: kind === "m" ? "memory" : "pack", confidence: "high", evidence: text || undefined, spoiler: false, sourceIds: kind === "m" ? [] : [kind === "2" ? "S2" : "S1"] };
    }),
    tags: (s.tags ?? []).map((id) => ({ id, confidence: "high" })),
    proposedTags: [],
  }));
}

const LISTS: { id: string; name: string; color: string; books: string[] }[] = [
  { id: "winter", name: "Winter evenings", color: "#3d7a9c", books: ["middlemarch", "left-hand-of-darkness", "name-of-the-rose", "frankenstein"] },
  { id: "book-club", name: "Book club shortlist", color: "#b0562b", books: ["never-let-me-go", "station-eleven", "beloved", "henrietta-lacks"] },
];

export const books = SEEDS.map((s, i): BookDetail => {
  const medium = s.medium ?? "fiction_book";
  const _id = s.id as Id<"books">;
  const addedAt = START + i * DAY;
  const js = judgements(s, medium);
  const { status, ...agg } = aggregateJudgements(js, rubricVersionFor(medium));
  return {
    _id,
    _creationTime: addedAt,
    title: s.title,
    subtitle: s.subtitle,
    authors: [s.author],
    year: s.year,
    pages: s.pages,
    description: s.description,
    subjects: [],
    medium,
    evidence: undefined,
    evidenceStatus: "ready",
    councilStatus: status,
    addedAt,
    coverColor: s.color,
    coverUrl: null,
    sources: [source(0, s), source(1, s)],
    judges: js.map((j) => ({ judge: j.judge, createdAt: addedAt, familiarity: j.familiarity, identity: j.identity })),
    enrichment: js.length ? { _id: `e-${s.id}` as Id<"enrichments">, _creationTime: addedAt, bookId: _id, rubricVersion: rubricVersionFor(medium), updatedAt: addedAt, ...agg } : null,
    listIds: LISTS.filter((l) => l.books.includes(s.id)).map((l) => l.id as Id<"lists">),
  };
});

export const lists: FunctionReturnType<typeof api.lists.all> = LISTS.map((l, i) => ({ _id: l.id as Id<"lists">, _creationTime: START, name: l.name, color: l.color, createdAt: START + i, count: l.books.length }));

const BOARD = "winter-reading" as Id<"boards">;
const itemId = (id: string) => `item-${id}` as Id<"boardItems">;

/** The board the app itself would make from the lists, plus a note and one "read after" arrow. */
export const board: NonNullable<FunctionReturnType<typeof api.boards.get>> = {
  board: { _id: BOARD, _creationTime: START, name: "Winter reading", createdAt: START, updatedAt: START },
  items: [
    ...layOutLists(LISTS.map((l) => ({ id: l.id as Id<"lists">, name: l.name, color: l.color, books: l.books as Id<"books">[] }))).map((i) => ({
      ...i,
      _id: itemId(i.kind === "zone" ? i.listId : i.bookId),
      _creationTime: START,
      boardId: BOARD,
    })),
    { _id: itemId("note"), _creationTime: START, boardId: BOARD, kind: "note", text: "Book club picks one of these. If it is Never Let Me Go, read Frankenstein first.", x: 1230, y: 136, w: 216, z: 20 },
  ],
  links: [{ _id: "link-1" as Id<"boardLinks">, _creationTime: START, boardId: BOARD, from: itemId("frankenstein"), to: itemId("never-let-me-go"), createdAt: START }],
};
