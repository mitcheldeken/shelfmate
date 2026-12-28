// Personality-fit rubric v1 — see docs/personality-fit-judge-spec.md
// Scores describe how much of a feature is PRESENT (0–4), never quality.

/** The fiction rubric's version. Each medium has its own: see rubricVersionFor. */
export const RUBRIC_VERSION = "core-1.0+fiction-1.0";

export type Medium = "fiction_book" | "nonfiction_book" | "screen";

/** Media the shelf can judge today. Screen is sketched in the spec but has no anchors or baselines yet. */
export const BOOK_MEDIA = ["fiction_book", "nonfiction_book"] as const;
export const MEDIUM_LABEL: Record<Medium, string> = { fiction_book: "Fiction", nonfiction_book: "Non-fiction", screen: "Film or series" };

const VERSIONS: Record<Medium, string> = {
  fiction_book: RUBRIC_VERSION,
  nonfiction_book: "core-1.0+nonfiction-1.0",
  screen: "core-1.0+screen-0",
};
export const rubricVersionFor = (medium: string | undefined): string => VERSIONS[(medium as Medium) ?? "fiction_book"] ?? RUBRIC_VERSION;

export type Feature = {
  id: string;
  label: string;
  definition: string;
  /** Generic level descriptors: these define the scale. */
  levels: { 0: string; 2: string; 4: string };
  /** Example works per medium: these illustrate the scale. */
  anchors: Partial<Record<Medium, [string, string, string]>>;
  screen4?: string;
  /** Tolerance gate only; never contributes to fit. */
  gate?: boolean;
  /** Medium module feature (not part of the shared core). */
  module?: Medium;
  /** Never shown to the user (spoiler risk). */
  hidden?: boolean;
};

const f = (
  id: string,
  label: string,
  definition: string,
  levels: [string, string, string],
  fiction: [string, string, string],
  screen4: string,
  extra: Partial<Feature> = {},
): Feature => ({
  id,
  label,
  definition,
  levels: { 0: levels[0], 2: levels[1], 4: levels[2] },
  anchors: { fiction_book: fiction },
  screen4,
  ...extra,
});

export const CORE_FEATURES: Feature[] = [
  f("ideas", "Ideas", "Abstract concepts explored for their own sake",
    ["No developed ideas", "A recurring idea with some consequences", "Sustained investigation of a premise organizes the work"],
    ["Bridget Jones's Diary", "Dark Matter", "Sophie's World"], "Arrival"),
  f("inference", "Inference demand", "The audience must reconstruct withheld facts, causes or chronology",
    ["Everything is explained", "A central mystery with guidance", "Essential connections persistently withheld"],
    ["The Alchemist", "Gone Girl", "And Then There Were None"], "Primer"),
  f("formal_experiment", "Formal experimentation", "Departure from conventional structure or presentation",
    ["Conventional, chronological telling", "Occasional structural departures (frames, shifts)", "Structure continually disrupts expectations"],
    ["The Hobbit", "Dracula", "House of Leaves"], "Memento"),
  f("expressive_style", "Expressive style", "The telling itself (prose, image, sound) commands attention",
    ["Unobtrusive delivery", "Recurrently foregrounded language", "Language continually commands attention"],
    ["The Da Vinci Code", "The Great Gatsby", "Lolita"], "The Grand Budapest Hotel"),
  f("interiority", "Interiority", "Access to subjective thought and perception",
    ["Characters seen from outside", "Recurring inner access", "Sustained subjectivity organizes the work"],
    ["The Da Vinci Code", "The Hunger Games", "Mrs Dalloway"], "Fleabag"),
  f("existential", "Existential weight", "Identity, mortality, freedom or meaning as the subject",
    ["Absent", "A recurring concern", "The central investigation"],
    ["The Da Vinci Code", "Station Eleven", "The Stranger"], "The Leftovers"),
  f("moral_contest", "Moral contestation", "Competing defensible values left in dispute",
    ["Clear moral order", "A consequential dilemma within clear alignment", "Incompatible defensible claims dominate, unresolved"],
    ["The Hobbit", "The Hunger Games", "Crime and Punishment"], "Breaking Bad"),
  f("systems", "Systems", "Worked-out rules, mechanisms or institutions, explained (0 if none)",
    ["No explained system", "Several rules explained and consequential", "Interacting mechanisms organize understanding"],
    ["Normal People", "Harry Potter and the Philosopher's Stone", "Mistborn: The Final Empire"], "The Wire"),
  f("factual", "Factual learning", "Real-world knowledge conveyed",
    ["None", "Recurring factual explanation", "Sustained instruction about the actual world"],
    ["The Road", "The Martian", "Moby-Dick"], "Planet Earth"),
  f("close_bonds", "Close bonds", "One-to-one relationships drive the work",
    ["Relationships peripheral", "Bonds share control with an external problem", "Forming or breaking bonds is the main plot"],
    ["The Martian", "Harry Potter and the Philosopher's Stone", "Normal People"], "Before Sunrise"),
  f("romance", "Romance", "Desire, courtship or sexual relationships",
    ["Absent", "A recurring romantic thread", "Romance is central"],
    ["The Martian", "The Great Gatsby", "Outlander"], "Bridgerton"),
  f("collective", "Groups & belonging", "Groups, belonging, ensemble dynamics",
    ["Peripheral", "Recurring group dynamics", "Membership and collective decisions are central"],
    ["The Martian", "Pride and Prejudice", "Middlemarch"], "Parks and Recreation"),
  f("power_status", "Power & status", "Rivalry, hierarchy, ambition, dominance",
    ["Peripheral", "Recurring status stakes", "Struggles over power drive the work"],
    ["Winnie-the-Pooh", "Pride and Prejudice", "A Game of Thrones"], "Succession"),
  f("mastery", "Mastery", "Skilled people solving hard problems",
    ["Peripheral", "Recurring competent problem-solving", "Detailed skilled performance drives the work"],
    ["The Catcher in the Rye", "Harry Potter and the Philosopher's Stone", "The Martian"], "Apollo 13"),
  f("rootedness", "Rootedness", "Family, tradition, place, the past",
    ["Peripheral", "Recurring ties to place and lineage", "Place and inherited ties organize the work"],
    ["The Martian", "To Kill a Mockingbird", "Pachinko"], "Downton Abbey"),
  f("warmth", "Warmth", "Kindness, care and reassurance shaping the tone",
    ["Negligible or undermined", "Meaningful support amid distrust", "Support and kindness pervade"],
    ["Blood Meridian", "Harry Potter and the Philosopher's Stone", "Anne of Green Gables"], "Ted Lasso"),
  f("bleakness", "Bleakness", "Hopelessness, futility and loss",
    ["Negligible", "Recurring loss", "Hopelessness pervades"],
    ["Anne of Green Gables", "The Great Gatsby", "The Road"], "Requiem for a Dream"),
  f("emotional_intensity", "Emotional intensity", "Strength of emotional expression, catharsis",
    ["Restrained", "Periodic peaks", "Sustained extremes"],
    ["The Da Vinci Code", "Pride and Prejudice", "A Little Life"], "This Is Us"),
  f("humor", "Humor", "Comedy as a sustained purpose",
    ["Negligible", "Recurring humor in a serious work", "Comedy dominates"],
    ["The Road", "Harry Potter and the Philosopher's Stone", "The Hitchhiker's Guide to the Galaxy"], "Brooklyn Nine-Nine"),
  f("threat", "Threat", "Sustained danger, dread or insecurity",
    ["Negligible", "Danger alternates with relief", "Persistent danger drives attention"],
    ["Pride and Prejudice", "Harry Potter and the Philosopher's Stone", "Misery"], "Alien"),
  f("graphic_harm", "Graphic harm", "Explicit depiction of bodily harm or cruelty (tolerance gate only)",
    ["Clearly non-graphic", "Occasional explicit detail", "Sustained explicit detail"],
    ["Pride and Prejudice", "The Hunger Games", "American Psycho"], "Saw", { gate: true }),
  f("momentum", "Momentum", "Rate of consequential events",
    ["Mostly static, reflective", "Plot alternates with conversation", "Rapid, continuous developments"],
    ["Mrs Dalloway", "Pride and Prejudice", "The Da Vinci Code"], "Mad Max: Fury Road"),
  f("reality_departure", "Reality departure", "Departure from the ordinary world",
    ["Ordinary possibility", "Limited departures", "A fundamentally impossible world"],
    ["Normal People", "Life of Pi", "The Lord of the Rings"], "Spirited Away"),
  f("exploration", "Exploration", "Journeys, new places, the unknown",
    ["Familiar territory", "Occasional discovery", "Discovery drives progression"],
    ["Misery", "The Hunger Games", "The Odyssey"], "Star Trek: The Next Generation"),
  f("convention", "Convention", "Follows a recognizable genre template",
    ["Defies templates", "Recognizable template with variations", "Closely follows a familiar formula"],
    ["Ulysses", "The Hunger Games", "Killing Floor"], "Law & Order"),
];

/**
 * Non-fiction example works for the core scale, 0 / 2 / 4. Chosen to be widely known, and to show
 * the level descriptors on non-fiction terms: a memoir's scenes, an argument's structure, a field
 * guide's facts. Like the fiction anchors they illustrate; the descriptors define.
 */
const NONFICTION_ANCHORS: Record<string, [string, string, string]> = {
  ideas: ["Open (Andre Agassi)", "Freakonomics", "Gödel, Escher, Bach"],
  inference: ["Atomic Habits", "In Cold Blood", "— (no reliable non-fiction example; apply the descriptor)"],
  formal_experiment: ["Sapiens", "The Year of Magical Thinking", "Bluets"],
  expressive_style: ["The 7 Habits of Highly Effective People", "A Short History of Nearly Everything", "Pilgrim at Tinker Creek"],
  interiority: ["Guns, Germs, and Steel", "Into Thin Air", "The Year of Magical Thinking"],
  existential: ["Freakonomics", "Into Thin Air", "Man's Search for Meaning"],
  moral_contest: ["Atomic Habits", "The Immortal Life of Henrietta Lacks", "Justice: What's the Right Thing to Do?"],
  systems: ["A Grief Observed", "Freakonomics", "The Selfish Gene"],
  factual: ["Meditations", "Educated", "Cosmos"],
  close_bonds: ["A Brief History of Time", "Shoe Dog", "Tuesdays with Morrie"],
  romance: ["Thinking, Fast and Slow", "Eat, Pray, Love", "Modern Romance"],
  collective: ["A Brief History of Time", "Into Thin Air", "Bowling Alone"],
  power_status: ["The Body: A Guide for Occupants", "Kitchen Confidential", "The Power Broker"],
  mastery: ["Meditations", "A Short History of Nearly Everything", "The Soul of a New Machine"],
  rootedness: ["A Brief History of Time", "Into Thin Air", "Hillbilly Elegy"],
  warmth: ["Bad Blood", "Born a Crime", "84, Charing Cross Road"],
  bleakness: ["Factfulness", "Educated", "Night"],
  emotional_intensity: ["The Selfish Gene", "Into Thin Air", "A Grief Observed"],
  humor: ["Night", "A Short History of Nearly Everything", "Me Talk Pretty One Day"],
  threat: ["Atomic Habits", "Into the Wild", "The Hot Zone"],
  graphic_harm: ["Quiet", "In Cold Blood", "The Rape of Nanking"],
  momentum: ["Meditations", "Educated", "Black Hawk Down"],
  // Score the departure the book depicts or reports, without judging whether it is true.
  reality_departure: ["Educated", "Heaven Is for Real", "Autobiography of a Yogi (score what a book reports, not whether it is true)"],
  exploration: ["Quiet", "The Omnivore's Dilemma", "The Lost City of Z"],
  convention: ["Gödel, Escher, Bach", "Sapiens", "Atomic Habits"],
};
for (const x of CORE_FEATURES) x.anchors.nonfiction_book = NONFICTION_ANCHORS[x.id];

export const MODULE_FEATURES: Feature[] = [
  {
    id: "practical",
    label: "Practical use",
    definition: "Explicit, reader-directed application: methods, advice or steps to apply (facts or ideas alone do not count)",
    levels: { 0: "Nothing to apply", 2: "Some actionable advice amid exposition", 4: "Built around steps the reader can follow" },
    anchors: { nonfiction_book: ["A Brief History of Time", "Thinking, Fast and Slow", "Atomic Habits"] },
    module: "nonfiction_book",
  },
  {
    id: "argument_support",
    label: "Argued with evidence",
    definition: "Visible support for claims (evidence, sources) and engagement with objections, whether or not the claims are right",
    levels: { 0: "Assertions without support", 2: "Main claims supported, objections rarely engaged", 4: "Claims systematically tied to evidence and counterarguments" },
    anchors: { nonfiction_book: ["Meditations", "Sapiens", "On the Origin of Species"] },
    module: "nonfiction_book",
  },
  {
    id: "narrative",
    label: "Told as a story",
    definition: "Presented through scenes, people and chronology rather than explanation, whatever the pace of events",
    levels: { 0: "Pure exposition or argument", 2: "Explanation carried by recurring stories", 4: "Reads as a story throughout" },
    anchors: { nonfiction_book: ["The Selfish Gene", "Freakonomics", "In Cold Blood"] },
    module: "nonfiction_book",
  },
  {
    id: "closure",
    label: "Closure",
    definition: "Central questions resolved by the end (needs ending evidence)",
    levels: { 0: "Central questions left open", 2: "Main plot resolved, meanings debatable", 4: "Everything explicitly resolved" },
    anchors: { fiction_book: ["The Book of the New Sun", "The Prestige", "The Martian"] },
    module: "fiction_book",
    hidden: true,
  },
];

export function rubricFor(medium: Medium): Feature[] {
  return [...CORE_FEATURES, ...MODULE_FEATURES.filter((m) => m.module === medium)];
}

export const FEATURE_BY_ID: Record<string, Feature> = Object.fromEntries(
  [...CORE_FEATURES, ...MODULE_FEATURES].map((x) => [x.id, x]),
);

/**
 * Frozen neutral points per feature (fiction): what the council gives an ordinary novel. Each is the
 * median consensus score of two judges, to the nearest half, over a set of varied novels picked to span
 * genres, not one reader's taste. Method: spec §6 and docs/calibration/README.md.
 *
 * The first values were a guess that most works score 0-1 on most features. The judges do not score
 * that way: a novel has recurring danger, inner access and relationships almost by default, so the
 * guess sat below nearly every score and no book could land under 50. Re-derive these the same way
 * when the rubric, the prompt or the judges change, never from the owner's own shelf.
 */
export const BASELINES: Record<string, number> = {
  ideas: 2, inference: 1.5, formal_experiment: 1, expressive_style: 1.5, interiority: 2.5,
  existential: 2, moral_contest: 1.5, systems: 1, factual: 0.5, close_bonds: 3, romance: 2,
  collective: 2, power_status: 2, mastery: 1.5, rootedness: 2, warmth: 2, bleakness: 2,
  emotional_intensity: 2, humor: 1, threat: 2, graphic_harm: 1, momentum: 2,
  reality_departure: 0, exploration: 1, convention: 2.5, closure: 3,
};

/**
 * Neutral points for non-fiction, measured the same way on the non-fiction list of
 * docs/calibration/golden-set.json. PROVISIONAL: the list is short and leans to narrative non-fiction, so a
 * median can be off by a point. Re-derive when more non-fiction has been judged.
 */
export const NONFICTION_BASELINES: Record<string, number> = {
  ideas: 2.5, inference: 0, formal_experiment: 1, expressive_style: 1, interiority: 1.5,
  existential: 2, moral_contest: 1, systems: 2.5, factual: 2.5, close_bonds: 1, romance: 0,
  collective: 2, power_status: 2, mastery: 2, rootedness: 1.5, warmth: 2, bleakness: 1.5,
  emotional_intensity: 2, humor: 0.5, threat: 1.5, graphic_harm: 0.5, momentum: 1.5,
  reality_departure: 0, exploration: 1, convention: 2.5, practical: 0.5, argument_support: 2, narrative: 3,
};

export function baselinesFor(medium: string | undefined): Record<string, number> {
  return medium === "nonfiction_book" ? NONFICTION_BASELINES : BASELINES;
}

/** Features that can take part in a fit for this medium: the core plus its own module. */
export function featureIdsFor(medium: string | undefined): Set<string> {
  return new Set(rubricFor(((medium as Medium) ?? "fiction_book")).map((x) => x.id));
}
