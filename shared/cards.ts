// Preference cards: an editable CONVENTION, not science. Each component lists ≤5 features
// with weights in {+2, +1, -1} and a one-line reason. See docs/personality-fit-judge-spec.md §6.

export type CardEntry = { f: string; w: 2 | 1 | -1; why: string };
export type Card = { id: string; label: string; entries: CardEntry[] };

const c = (id: string, label: string, entries: CardEntry[]): Card => ({ id, label, entries });

export const FUNCTION_CARDS: Card[] = [
  c("Ne", "Extraverted intuition", [
    { f: "ideas", w: 2, why: "chases possibilities and what-ifs" },
    { f: "reality_departure", w: 1, why: "enjoys worlds that bend the rules" },
    { f: "exploration", w: 1, why: "likes the new and unfamiliar" },
    { f: "humor", w: 1, why: "playful connections" },
    { f: "convention", w: -1, why: "formula feels predictable" },
  ]),
  c("Ni", "Introverted intuition", [
    { f: "existential", w: 2, why: "drawn to meaning and destiny" },
    { f: "inference", w: 1, why: "likes converging on a hidden pattern" },
    { f: "interiority", w: 1, why: "inner vision and perception" },
    { f: "formal_experiment", w: 1, why: "symbolic, layered telling" },
    { f: "convention", w: -1, why: "formula gives nothing to read into" },
  ]),
  c("Se", "Extraverted sensing", [
    { f: "momentum", w: 2, why: "wants things to happen" },
    { f: "threat", w: 1, why: "enjoys stakes in the moment" },
    { f: "exploration", w: 1, why: "physical journeys and places" },
    { f: "mastery", w: 1, why: "skilled action on the page" },
    { f: "interiority", w: -1, why: "long inner monologue stalls" },
  ]),
  c("Si", "Introverted sensing", [
    { f: "rootedness", w: 2, why: "tradition, place, history" },
    { f: "convention", w: 1, why: "the comfort of a known form" },
    { f: "factual", w: 1, why: "concrete, accurate detail" },
    { f: "warmth", w: 1, why: "familiar, reassuring tone" },
    { f: "formal_experiment", w: -1, why: "disorienting structure" },
  ]),
  c("Ti", "Introverted thinking", [
    { f: "inference", w: 2, why: "enjoys taking a puzzle apart" },
    { f: "systems", w: 2, why: "wants rules that hold together" },
    { f: "ideas", w: 1, why: "concepts examined for their own sake" },
    { f: "emotional_intensity", w: -1, why: "melodrama reads as noise" },
  ]),
  c("Te", "Extraverted thinking", [
    { f: "mastery", w: 2, why: "competence and problem-solving" },
    { f: "systems", w: 1, why: "how institutions and machines work" },
    { f: "factual", w: 1, why: "useful real-world knowledge" },
    { f: "power_status", w: 1, why: "strategy, ambition, outcomes" },
  ]),
  c("Fi", "Introverted feeling", [
    { f: "interiority", w: 2, why: "a character's inner life" },
    { f: "moral_contest", w: 1, why: "values tested in hard choices" },
    { f: "existential", w: 1, why: "authenticity and identity" },
    { f: "close_bonds", w: 1, why: "intimate one-to-one bonds" },
    { f: "convention", w: -1, why: "stock characters feel hollow" },
  ]),
  c("Fe", "Extraverted feeling", [
    { f: "collective", w: 2, why: "groups and belonging" },
    { f: "warmth", w: 2, why: "kindness and harmony" },
    { f: "close_bonds", w: 1, why: "relationships carry the story" },
    { f: "emotional_intensity", w: 1, why: "shared, expressed feeling" },
    { f: "bleakness", w: -1, why: "relentless despair" },
  ]),
];

export const ENNEAGRAM_CARDS: Card[] = [
  c("1", "Type 1", [
    { f: "moral_contest", w: 2, why: "engages with right and wrong" },
    { f: "mastery", w: 1, why: "things done well" },
    { f: "rootedness", w: 1, why: "principle and duty" },
  ]),
  c("2", "Type 2", [
    { f: "close_bonds", w: 2, why: "relationships first" },
    { f: "warmth", w: 2, why: "care and kindness" },
    { f: "emotional_intensity", w: 1, why: "felt connection" },
    { f: "romance", w: 1, why: "love stories" },
  ]),
  c("3", "Type 3", [
    { f: "mastery", w: 2, why: "achievement and competence" },
    { f: "power_status", w: 2, why: "ambition and success" },
    { f: "momentum", w: 1, why: "forward drive" },
  ]),
  c("4", "Type 4", [
    { f: "interiority", w: 2, why: "a rich inner life" },
    { f: "expressive_style", w: 2, why: "beauty in the telling" },
    { f: "existential", w: 1, why: "identity and meaning" },
    { f: "bleakness", w: 1, why: "comfortable with melancholy" },
    { f: "romance", w: 1, why: "longing" },
  ]),
  c("5", "Type 5", [
    { f: "ideas", w: 2, why: "understanding for its own sake" },
    { f: "systems", w: 2, why: "how things work" },
    { f: "inference", w: 1, why: "figuring it out" },
    { f: "factual", w: 1, why: "knowledge gained" },
  ]),
  c("6", "Type 6", [
    { f: "collective", w: 2, why: "loyalty and belonging" },
    { f: "threat", w: 1, why: "danger met and handled" },
    { f: "rootedness", w: 1, why: "security and trust" },
    { f: "convention", w: 1, why: "reliable forms" },
    { f: "moral_contest", w: 1, why: "testing authority" },
  ]),
  c("7", "Type 7", [
    { f: "exploration", w: 2, why: "new experiences" },
    { f: "humor", w: 2, why: "fun and wit" },
    { f: "momentum", w: 1, why: "pace and variety" },
    { f: "reality_departure", w: 1, why: "imaginative worlds" },
    { f: "bleakness", w: -1, why: "avoids heaviness" },
  ]),
  c("8", "Type 8", [
    { f: "power_status", w: 2, why: "power and control" },
    { f: "threat", w: 1, why: "confrontation" },
    { f: "momentum", w: 1, why: "decisive action" },
    { f: "mastery", w: 1, why: "strength shown" },
  ]),
  c("9", "Type 9", [
    { f: "warmth", w: 2, why: "peace and comfort" },
    { f: "rootedness", w: 1, why: "settled belonging" },
    { f: "collective", w: 1, why: "harmony in groups" },
    { f: "convention", w: 1, why: "easy, familiar forms" },
    { f: "threat", w: -1, why: "avoids sustained conflict" },
  ]),
];

export const INSTINCT_CARDS: Card[] = [
  c("sp", "Self-preservation", [
    { f: "mastery", w: 1, why: "practical competence" },
    { f: "factual", w: 1, why: "useful knowledge" },
    { f: "threat", w: 1, why: "survival stakes" },
    { f: "rootedness", w: 1, why: "home and security" },
  ]),
  c("so", "Social", [
    { f: "collective", w: 2, why: "groups and belonging" },
    { f: "power_status", w: 1, why: "status and roles" },
  ]),
  c("sx", "One-to-one", [
    { f: "romance", w: 2, why: "attraction and intensity" },
    { f: "emotional_intensity", w: 2, why: "charged feeling" },
  ]),
];

/** Big Five cards describe the HIGH pole; a low score flips the sign. Used only when supplied. */
export const BIG_FIVE_CARDS: Card[] = [
  c("O", "Openness", [
    { f: "ideas", w: 1, why: "intellectual curiosity" },
    { f: "reality_departure", w: 1, why: "imagination" },
    { f: "formal_experiment", w: 1, why: "novel forms" },
    { f: "expressive_style", w: 1, why: "aesthetic sensitivity" },
    { f: "convention", w: -1, why: "routine" },
  ]),
  c("C", "Conscientiousness", [
    { f: "convention", w: 1, why: "order and structure" },
    { f: "systems", w: 1, why: "clear rules" },
    { f: "mastery", w: 1, why: "diligence rewarded" },
  ]),
  c("E", "Extraversion", [
    { f: "humor", w: 1, why: "fun and sociability" },
    { f: "collective", w: 1, why: "people and groups" },
    { f: "momentum", w: 1, why: "excitement" },
  ]),
  c("A", "Agreeableness", [
    { f: "warmth", w: 2, why: "kindness" },
    { f: "close_bonds", w: 1, why: "caring relationships" },
  ]),
  c("N", "Neuroticism", [
    { f: "emotional_intensity", w: 1, why: "strong feelings resonate (direction varies)" },
    { f: "bleakness", w: 1, why: "sad stories resonate (direction varies)" },
  ]),
];

/**
 * Medium-module entries (spec §3: at most 2 per card). They only count for works of that medium:
 * computeFit drops weights on features a medium's rubric does not have.
 */
const MODULE_ENTRIES: Record<string, CardEntry[]> = {
  // Non-fiction. Module weight stays at or under 20% of each card's total (checked in cards.test.ts).
  Te: [{ f: "practical", w: 1, why: "know-how to put to use" }],
  Ti: [{ f: "argument_support", w: 1, why: "claims that survive scrutiny" }],
  Se: [{ f: "practical", w: 1, why: "hands-on, usable" }],
  Si: [{ f: "practical", w: 1, why: "explicit procedures" }],
  Fe: [{ f: "narrative", w: 1, why: "people's stories" }],
  "1": [{ f: "practical", w: 1, why: "self-improvement" }],
  "2": [{ f: "narrative", w: 1, why: "human stories" }],
  "3": [{ f: "practical", w: 1, why: "results you can use" }],
  "5": [{ f: "argument_support", w: 1, why: "knowing why it is true" }],
  "6": [{ f: "argument_support", w: 1, why: "sources and objections made inspectable" }],
  "8": [{ f: "practical", w: 1, why: "actionable agency" }],
  sp: [{ f: "practical", w: 1, why: "useful for daily life" }],
}

for (const card of [...FUNCTION_CARDS, ...ENNEAGRAM_CARDS, ...INSTINCT_CARDS, ...BIG_FIVE_CARDS]) card.entries.push(...(MODULE_ENTRIES[card.id] ?? []));

export const CARD_BY_ID: Record<string, Card> = Object.fromEntries(
  [...FUNCTION_CARDS, ...ENNEAGRAM_CARDS, ...INSTINCT_CARDS, ...BIG_FIVE_CARDS].map((x) => [x.id, x]),
);
