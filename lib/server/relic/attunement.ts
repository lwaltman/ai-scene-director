// Treasure in the escape: NOVA learns more about the request in hand from
// which treasure the player picks. When the request is a gift, the first
// three rounds are about the person it is for, not about the player; the
// last two, about how the player wants to save on it. A pursuer the player wrecks throws a
// treasure, which comes up on screen as three cards.
//
// A model writes each set of three from the choices before it, so the fourth
// is not the one a different player would get. What it may write is narrow.
// The kind of each round is fixed here, each option must carry one of the
// values the code allows for that round, merchants come only from the
// commerce layer's own list and keep their own names, and nothing it writes
// may state a discount, a price or a code. Anything that breaks those rules
// is replaced by the scripted set, which is also what is thrown when no
// model is configured or none answers in time.

import { CATEGORY_IDS, type CategoryId, type Merchant } from "@/lib/relic/commerce-types";
import {
  ATTUNE_KINDS,
  ATTUNE_ROUNDS,
  type AttuneKind,
  type AttuneOption,
  type AttunePick,
  type AttuneRound,
  CATEGORY_NAMES,
  PRIORITY_IDS,
  PRIORITY_NAMES,
  SAVING_IDS,
  SAVING_NAMES,
  type Subject,
  type Taste,
  categoryOf,
  describeTaste,
  withPick,
} from "@/lib/relic/taste";

export type RawRound = {
  question: string;
  line: string;
  options: { value: string; label: string; detail: string }[];
};

export const ROUND_SCHEMA = {
  type: "object",
  properties: {
    question: { type: "string", description: "The choice in at most seven words." },
    line: { type: "string", description: "What NOVA says, at most 26 words." },
    options: {
      type: "array",
      items: {
        type: "object",
        properties: {
          value: { type: "string" },
          label: { type: "string", description: "Two to four words." },
          detail: { type: "string", description: "One line, at most 14 words." },
        },
        required: ["value", "label", "detail"],
        additionalProperties: false,
      },
    },
  },
  required: ["question", "line", "options"],
  additionalProperties: false,
};

export const CLOSING_SCHEMA = {
  type: "object",
  properties: {
    summary: { type: "string", description: "One sentence about the player, at most 34 words." },
    line: { type: "string", description: "What NOVA says, at most 26 words." },
  },
  required: ["summary", "line"],
  additionalProperties: false,
};

export const INSTRUCTIONS = `You write one moment at a time for NEON PROTOCOL: RELIC HUNTERS. The player is escaping a hostile city on a hovercraft, chased by security riders, armoured trucks and half-grown, half-built creatures. A pursuer the player wrecks throws an ancient treasure, which opens into three cards, each with a short label; the chase holds still while the player picks the one they prefer. NOVA, the player's small floating robot companion, has worked out that the treasures answer to the player, and reads each choice to learn more about what the player is shopping for right now: the request they made before the chase. She is intelligent, curious, dry-witted, a little mischievous and protective of the player's budget, and calls the player "Commander".

There are five rounds, always in this order. You are told which one to write, what the player has chosen so far and what they passed over, their shopping request if they made one, and who it is for if it is a gift.

EVERY ROUND IS ABOUT THE REQUEST. Its purpose is to narrow down what the player is trying to buy, so that NOVA can do the job better.
- If the request is a gift for someone (you are told "This is for: ..."), rounds 1 to 3 are about THAT PERSON, never about the player's own taste. Name them in the question as the player did ("your brother"): "What is your brother into?", "Which shop is more him?", "What would he reach for?". Build the options from what the player said about them, and write each detail about them.
- If the request is for the player themselves, rounds 1 to 3 are about the thing they asked for: what kind of it, where from, and which quality of it matters.
- If there is no request at all, the rounds are about the player's own taste.
- Rounds 4 and 5 are always about the player, who is the one paying: how they want to save on this purchase.

1. category: which kind of thing to look among, for this request.
   - WITH a request: all three options stay INSIDE the request. They are three different kinds of thing that answer it, never a step away from it. For "someone who loves music": headphones, speakers, a turntable; not clothes, not bags. Each option's value is "categoryid:kind", where categoryid is the category id that kind of thing belongs to and kind is one or two lower-case words for it, such as "technology:headphones". Options may share a category id; the kinds must differ. Choose kinds that stores on the merchant list actually sell.
   - WITHOUT a request: each option's value is one of the category ids you are given, all different.
   Label each as an evocative two or three word name for that kind of thing, and say in detail, in plain words, what it covers.
2. merchant: which shop suits this request (for a gift, which is most like the person). Each option's value is a merchant id from the list you are given, all different. Choose three whose "sells" list includes the kind of thing they chose in round 1, and which fit the request; as different from one another as that allows. Never offer a shop that does not sell it. The label is replaced with the merchant's own name. detail says what that merchant sells, from its "sells" list only.
3. style: what kind of thing fits (for a gift, what the person would reach for), within what has been chosen so far. Each option's value is one lower-case word for a quality ("classic", "playful", "practical", "handmade", "cutting-edge"), all different and genuinely opposed, so that the choice says something. Tie the labels to their earlier choices.
4. saving: how they like a saving to arrive. The three values are exactly percent_off, amount_off and free_shipping, one each. Describe each as a way of saving, in words that fit what they have been choosing.
5. priority: what matters most to them in a coupon. The three values are exactly verified (codes known to work), no_minimum (no minimum spend) and biggest (the largest saving, whatever the conditions), one each.

Rules for every round:
- Exactly three options. Never repeat something already chosen or passed over.
- Labels are two or three short words. detail is at most twelve words.
- You know nothing about any merchant's offers. Never state or imply a specific discount, percentage, amount, price, code, or whether anything is verified. Rounds 4 and 5 are about what the player prefers, not about any offer that exists. Use no digits and no currency or percent signs anywhere.
- question is the choice in at most seven words ("What is your brother into?").
- line is what NOVA says as the cards appear, at most 18 words, in the middle of a chase. From round 2 on she reacts in a few words to what the player just took, then turns to the new three. She never says what the player "should" take, and she never describes the pursuers, the road or anything else happening in the chase: only the player's choice and the three cards.`;

export const CLOSING_INSTRUCTIONS = `You write the last moment of a thread in NEON PROTOCOL: RELIC HUNTERS. During a hovercraft escape the player has picked five treasures, each from three cards, and those choices told NOVA, their small floating robot companion, more about what they are shopping for and how they want to save on it. NOVA is intelligent, curious, dry-witted, a little mischievous and protective of the player's budget, and calls the player "Commander".

You are given what the player chose and what they passed over. Write:
- summary: one sentence of at most 34 words, in the second person ("You..."), saying what the choices show about this request and how the player wants to save on it. If it is a gift (you are told who it is for), the first part is about what suits that person ("For your brother you are looking among ..."), not about the player's own taste. Plain and specific, drawn only from the choices. No flattery.
- line: what NOVA says, still mid-chase, at most 22 words: what she will now do differently for them. All she can truthfully promise is this: she will look first into the kinds of merchants they favour, and show them first the offers that suit how they like to save. She does not hide, skip or filter out any offer, and she cannot promise that any offer exists.

You know nothing about any merchant's offers. Never state or imply a specific discount, percentage, amount, price or code. Use no digits and no currency or percent signs.`;

const clean = (value: unknown, max: number) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
/** Anything that reads like a stated offer. Preferences never need a number. */
const STATES_AN_OFFER = /[\d%$€£]|\bcode\s+[A-Z]/;
const sound = (text: string) => Boolean(text) && !STATES_AN_OFFER.test(text);

export function kindFor(picks: AttunePick[]): AttuneKind | null {
  return ATTUNE_KINDS[picks.length] ?? null;
}

/** Who the request is for, as a line for the model. */
export const subjectLine = (subject: Subject | null) =>
  subject ? `This is for: ${subject.name}${subject.interests.length ? `, who is into ${subject.interests.join(", ")}` : ""}.` : "";

export function userMessageFor(kind: AttuneKind, picks: AttunePick[], request: string, merchants: Merchant[], subject: Subject | null = null) {
  const allowed =
    kind === "category"
      ? `Category ids: ${CATEGORY_IDS.map((id) => `${id} (${CATEGORY_NAMES[id]})`).join(", ")}${
          request
            ? `\nWhat the stores sell, so the kinds you offer can be bought:\n${JSON.stringify(merchants.map(({ name, category, tags }) => ({ name, category, sells: tags })))}`
            : ""
        }`
      : kind === "merchant"
        ? `Merchants:\n${JSON.stringify(merchants.map(({ id, name, category, tags }) => ({ id, name, category, sells: tags })))}`
        : "";
  return [
    `Write round ${picks.length + 1} of ${ATTUNE_ROUNDS}: ${kind}.`,
    allowed,
    picks.length
      ? `So far:\n${picks.map((pick, index) => `${index + 1}. ${pick.kind}: chose "${pick.label}" (${pick.value}); passed over ${pick.passed.map((label) => `"${label}"`).join(" and ")}`).join("\n")}`
      : "This is the first round: nothing has been chosen yet.",
    request ? `Their shopping request: ${request}` : "They have not asked for anything to shop for.",
    subjectLine(subject),
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ---------------------------------------------------------------------------
// The scripted treasure: used when no model is configured, none answers, or what
// it wrote cannot be used.
// ---------------------------------------------------------------------------

const CATEGORY_HOLOGRAMS: Record<CategoryId, { label: string; detail: string; words: string[] }> = {
  technology: { label: "Signal and sound", detail: "Headphones, cameras, things that hum", words: ["tech", "headphone", "audio", "camera", "gaming", "laptop", "phone", "gadget"] },
  fashion: { label: "Cloth and leather", detail: "Clothes, shoes, bags, things worn", words: ["fashion", "cloth", "shoe", "bag", "jacket", "dress", "style", "wear"] },
  beauty: { label: "Scent and ritual", detail: "Skincare, fragrance, small luxuries", words: ["beauty", "skin", "perfume", "fragrance", "makeup", "spa"] },
  outdoor: { label: "Road and trail", detail: "Luggage, travel and the outdoors", words: ["travel", "trip", "luggage", "outdoor", "hik", "camp", "ski", "sport"] },
  home: { label: "Hearth and table", detail: "Things for the home and for hosting", words: ["home", "kitchen", "decor", "candle", "cozy", "furniture", "gift"] },
};

const SCRIPTED_STYLES: AttuneOption[] = [
  { value: "classic", label: "The lasting classic", detail: "Made to be kept for years" },
  { value: "cutting-edge", label: "The newest thing", detail: "Whatever came out this season" },
  { value: "practical", label: "The useful one", detail: "Used every day, admired by nobody" },
];

const SCRIPTED_SAVINGS: AttuneOption[] = [
  { value: "percent_off", label: "A share of the price", detail: SAVING_NAMES.percent_off },
  { value: "amount_off", label: "Coins off the total", detail: SAVING_NAMES.amount_off },
  { value: "free_shipping", label: "Carried to your door", detail: SAVING_NAMES.free_shipping },
];

const SCRIPTED_PRIORITIES: AttuneOption[] = [
  { value: "verified", label: "Proven to work", detail: PRIORITY_NAMES.verified },
  { value: "no_minimum", label: "No strings", detail: PRIORITY_NAMES.no_minimum },
  { value: "biggest", label: "The largest number", detail: "The biggest saving, whatever the conditions" },
];

const SCRIPTED_WORDS: Record<AttuneKind, { question: string; first: string; after: (label: string) => string }> = {
  category: {
    question: "What draws you in?",
    first: "It threw treasure, Commander. Three ways it could open. Pick the one that pulls at you.",
    after: () => "It threw treasure, Commander. Pick the one that pulls at you.",
  },
  merchant: {
    question: "Whose door first?",
    first: "Three merchants' marks. Whose door would you walk through first?",
    after: (label) => `"${label}". Noted. These carry merchants' marks: whose door first?`,
  },
  style: {
    question: "Which would you reach for?",
    first: "Three ways a thing can be. Which do you reach for?",
    after: (label) => `${label}. Interesting company. Three ways a thing can be: which do you reach for?`,
  },
  saving: {
    question: "How should a saving arrive?",
    first: "Now the part I care about. How do you like a saving to arrive?",
    after: (label) => `"${label}". That narrows things. Now: how do you like a saving to arrive?`,
  },
  priority: {
    question: "What matters most in a coupon?",
    first: "Last one. In a coupon, what matters most to you?",
    after: (label) => `"${label}". Last one, Commander. In a coupon, what matters most to you?`,
  },
};

function orderedCategories(request: string): CategoryId[] {
  const text = request.toLowerCase();
  return [...CATEGORY_IDS]
    .map((id, index) => ({
      id,
      score: CATEGORY_HOLOGRAMS[id].words.filter((word) => text.includes(word)).length * 10 - index,
    }))
    .sort((a, b) => b.score - a.score)
    .map((item) => item.id);
}

function merchantOptions(picks: AttunePick[], merchants: Merchant[]): AttuneOption[] {
  const category = categoryOf(picks.find((pick) => pick.kind === "category")?.value);
  const ranked = [
    ...merchants.filter((merchant) => merchant.category === category),
    ...merchants.filter((merchant) => merchant.category !== category),
  ];
  return ranked.slice(0, 3).map((merchant) => ({
    value: merchant.id,
    label: merchant.name,
    detail: `Sells ${merchant.tags.slice(0, 3).join(", ")}`,
  }));
}

function scriptedOptions(kind: AttuneKind, picks: AttunePick[], request: string, merchants: Merchant[]) {
  if (kind === "category") {
    return orderedCategories(request)
      .slice(0, 3)
      .map((id) => ({ value: id, label: CATEGORY_HOLOGRAMS[id].label, detail: CATEGORY_HOLOGRAMS[id].detail }));
  }
  if (kind === "merchant") return merchantOptions(picks, merchants);
  if (kind === "style") return SCRIPTED_STYLES;
  if (kind === "saving") return SCRIPTED_SAVINGS;
  return SCRIPTED_PRIORITIES;
}

/** The scripted question, about the person the request is for when there is one. */
function scriptedQuestion(kind: AttuneKind, subject: Subject | null) {
  if (!subject || kind === "saving" || kind === "priority") return SCRIPTED_WORDS[kind].question;
  const who = `${subject.name.charAt(0).toUpperCase()}${subject.name.slice(1)}`;
  return kind === "category" ? `What is ${subject.name} into?` : kind === "merchant" ? `Which shop is more ${subject.name}?` : `${who}: which would they reach for?`;
}

export function scriptedRound(
  picks: AttunePick[],
  request: string,
  merchants: Merchant[],
  simulated: boolean,
  subject: Subject | null = null,
): AttuneRound | null {
  const kind = kindFor(picks);
  if (!kind) return null;
  const options = scriptedOptions(kind, picks, request, merchants);
  if (options.length < 3) return null;
  const words = SCRIPTED_WORDS[kind];
  const last = picks[picks.length - 1];
  return {
    index: picks.length,
    total: ATTUNE_ROUNDS,
    kind,
    question: scriptedQuestion(kind, subject),
    line:
      subject && kind === "category"
        ? `It threw treasure, Commander. Three kinds of thing. Which is ${subject.name}?`
        : last
          ? words.after(last.label)
          : words.first,
    options,
    simulated: kind === "merchant" && simulated,
    engine: "scripted",
  };
}

/**
 * Check a model's round and turn it into one the game can trust, or null
 * when it cannot be used. Values are held to what this round allows.
 */
export function finishRound(raw: RawRound, picks: AttunePick[], merchants: Merchant[], simulated: boolean): AttuneRound | null {
  const kind = kindFor(picks);
  if (!kind || !Array.isArray(raw?.options)) return null;
  const byId = new Map(merchants.map((merchant) => [merchant.id, merchant]));
  const allowed: readonly string[] | null =
    kind === "category" ? CATEGORY_IDS : kind === "saving" ? SAVING_IDS : kind === "priority" ? PRIORITY_IDS : null;
  const seen = new Set<string>();
  const options: AttuneOption[] = [];
  for (const item of raw.options) {
    let value = clean(item?.value, 60);
    let label = clean(item?.label, 28);
    const detail = clean(item?.detail, 70);
    if (kind === "merchant") {
      const merchant = byId.get(value);
      if (!merchant) continue;
      // A merchant is always shown under its own name.
      label = merchant.name;
    } else if (kind === "style") {
      value = value.toLowerCase().replace(/[^a-z-]/g, "").slice(0, 24);
    } else if (kind === "category") {
      // A category, or a kind of thing within one: "technology:headphones".
      const [id, ...rest] = value.toLowerCase().split(":");
      if (!CATEGORY_IDS.some((category) => category === id)) continue;
      const within = rest.join(" ").replace(/[^a-z -]/g, "").trim().slice(0, 28);
      value = within ? `${id}:${within}` : id;
    } else if (!allowed?.includes(value)) {
      continue;
    }
    if (!value || seen.has(value) || !sound(detail) || (kind !== "merchant" && !sound(label))) continue;
    seen.add(value);
    options.push({ value, label, detail });
  }
  if (options.length < 3) return null;
  // The two coupon rounds must offer all three ways, no more and no fewer.
  if ((kind === "saving" || kind === "priority") && options.length !== 3) return null;
  const question = clean(raw.question, 60);
  const line = clean(raw.line, 220);
  if (!sound(question) || !sound(line)) return null;
  return {
    index: picks.length,
    total: ATTUNE_ROUNDS,
    kind,
    question,
    line,
    options: options.slice(0, 3),
    simulated: kind === "merchant" && simulated,
    engine: "claude",
  };
}

/** The taste these picks describe, for the closing words. */
export function tasteFrom(picks: AttunePick[]) {
  return picks.reduce<Taste | null>((taste, pick) => withPick(taste, pick), null);
}

export function scriptedClosing(picks: AttunePick[]) {
  const taste = tasteFrom(picks);
  return {
    summary: taste ? describeTaste(taste) : "",
    line: "That will do, Commander. I'll look where you would look, and show you first the offers that suit how you save.",
    engine: "scripted" as const,
  };
}

export function finishClosing(raw: { summary?: unknown; line?: unknown }, picks: AttunePick[]) {
  const summary = clean(raw?.summary, 240);
  const line = clean(raw?.line, 220);
  if (!sound(summary) || !sound(line)) return scriptedClosing(picks);
  return { summary, line, engine: "claude" as const };
}

/** Picks that arrived over the network, kept only where they are well formed and in order. */
export function cleanPicks(raw: unknown): AttunePick[] {
  if (!Array.isArray(raw)) return [];
  const picks: AttunePick[] = [];
  for (const [index, item] of raw.slice(0, ATTUNE_ROUNDS).entries()) {
    const kind = ATTUNE_KINDS[index];
    const value = clean(item?.value, 60);
    const label = clean(item?.label, 40);
    if (item?.kind !== kind || !value || !label) break;
    picks.push({
      kind,
      value,
      label,
      passed: (Array.isArray(item.passed) ? item.passed : []).map((entry: unknown) => clean(entry, 40)).filter(Boolean).slice(0, 2),
    });
  }
  return picks;
}
