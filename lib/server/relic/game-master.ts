// The Game Master turns a request into an expedition: a title, a line of
// story, NOVA's briefing, and which merchants (if any) NOVA should look
// into while the player explores. Every expedition is played on a template
// the game really has, so nothing here can ask for a room, an enemy or an
// ability that does not exist. The Game Master is given the list of
// merchants and nothing about their offers, so it cannot state or invent
// one. Everything it returns is checked here before the game uses it.

import {
  CATEGORY_IDS,
  type CategoryId,
  type CommerceMode,
  type Merchant,
} from "@/lib/relic/commerce-types";
import { CATEGORY_NAMES, type Taste } from "@/lib/relic/taste";
import type { Expedition } from "@/lib/relic/types";

/** At most this many merchants are scanned per mission, to respect lookup caps. */
export const MERCHANTS_PER_MISSION = 4;
/** With several people to buy for, a few more, still within lookup caps. */
export const MERCHANTS_PER_PLAN = 6;
const MERCHANTS_PER_RECIPIENT = 2;
const MAX_RECIPIENTS = 5;

export type RawExpedition = {
  title: string;
  storyline: string;
  shoppingGoal: string;
  budget: number;
  category: string;
  merchants: { id: string; relevance: number }[];
  recipients?: { name: string; interests: string[]; weight: number; merchants: string[] }[];
  briefing: string;
};

export const EXPEDITION_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string", description: "Two to four words, like a film title." },
    storyline: { type: "string", description: "One sentence, at most 28 words." },
    shoppingGoal: {
      type: "string",
      description: "What the player wants to buy, at most 14 words, or empty for a pure adventure.",
    },
    budget: { type: "number", description: "Dollars, or 0 when none was given." },
    category: { type: "string", enum: [...CATEGORY_IDS] },
    merchants: {
      type: "array",
      items: {
        type: "object",
        properties: {
          id: { type: "string" },
          relevance: { type: "number", description: "0 to 1." },
        },
        required: ["id", "relevance"],
        additionalProperties: false,
      },
    },
    recipients: {
      type: "array",
      items: {
        type: "object",
        properties: {
          name: { type: "string", description: 'As the player would say it: "your girlfriend".' },
          interests: { type: "array", items: { type: "string" } },
          weight: { type: "number", description: "1 to 3: their relative share of the budget." },
          merchants: { type: "array", items: { type: "string" } },
        },
        required: ["name", "interests", "weight", "merchants"],
        additionalProperties: false,
      },
    },
    briefing: { type: "string", description: "One or two short sentences, at most 30 words." },
  },
  required: [
    "title",
    "storyline",
    "shoppingGoal",
    "budget",
    "category",
    "merchants",
    "recipients",
    "briefing",
  ],
  additionalProperties: false,
};

export const INSTRUCTIONS = `You are the Game Master of NEON PROTOCOL: RELIC HUNTERS, an action-adventure game set in 2187. The player is a Relic Hunter who steps through dimensional rifts beneath Neon City to recover ancient technological relics, with NOVA, a small, witty floating robot companion. The fiction is entertainment. When the player is shopping for something, NOVA also looks into real merchant promotions while they explore, and what she finds is shown beside the relic at the end.

You receive the player's request and the list of merchants NOVA can look into, as JSON. Return one JSON object that turns the request into an expedition.

The expedition is always played in the same place, which you must not contradict: the Forgotten Laboratory, an abandoned acoustic research facility. The player explores it, dodges a patrol drone, restores power by activating two energy nodes (NOVA activates one remotely), defeats a Sentinel Guardian and recovers the Sonic Core relic. Theme the title and story to the request, but do not promise other places, enemies, puzzles, abilities or relics.

You know nothing about any merchant's current offers. Never state or imply an offer, a discount, a price, a code or whether anything is verified.

Fields:
- title: two to four words in the style of an adventure title, tied to the request ("The Sonic Phantom" for headphones, "Ghost in the Machine" for gaming). No colons.
- storyline: one sentence of at most 30 words setting up why the laboratory matters tonight, in present tense.
- shoppingGoal: what the player wants to buy, in at most 14 words, or "" when the request is only for an adventure ("surprise me", "take me somewhere mysterious").
- budget: the budget in dollars if the request gives one, otherwise 0.
- category: the one category that fits what they are shopping for: technology, fashion, beauty, outdoor (travel, luggage, sports) or home (home goods, lifestyle, general gifts). Use technology for a pure adventure.
- merchants: up to ${MERCHANTS_PER_MISSION} merchants from the list, best fit first, using their ids exactly, with relevance 0 to 1. Empty when shoppingGoal is "".
- recipients: the people the player is buying for, when the request names any ("my girlfriend, my parents and my brother" is three; "someone who loves music" is one). For each: name as the player would say it, starting with "your" where it fits ("your girlfriend"); one to three short interests if given or reasonably implied, otherwise none; weight 1 to 3 for their relative share of the budget (2 unless the request suggests otherwise); and up to ${MERCHANTS_PER_RECIPIENT} merchant ids from the list that suit them. Empty when the request names nobody. Do not give dollar amounts: the shares are worked out from the weights.
- If you are told what NOVA has learned about the player's taste, use it only to choose between merchants that fit the request equally well, and to colour the briefing. The request always comes first: never add a merchant that does not fit it.
- briefing: what NOVA says as the expedition is accepted, at most 32 words. NOVA is intelligent, curious, dry-witted, a little mischievous and protective of the player's budget, and calls the player "Commander". If the player is shopping, she says she will look into it while they explore; she has found nothing yet.`;

export function userMessageFor(request: string, merchants: Merchant[], taste: Taste | null = null) {
  return `Merchants the scanner can reach:\n${JSON.stringify(
    merchants.map(({ id, name, category, tags }) => ({ id, name, category, sells: tags })),
  )}\n\nPlayer's request: ${request}${tasteNote(taste, merchants)}`;
}

/** What the escape taught NOVA, for breaking ties between merchants. */
function tasteNote(taste: Taste | null, merchants: Merchant[]) {
  if (!taste) return "";
  const known = new Set(merchants.map((merchant) => merchant.id));
  const lines = [
    taste.categories.length ? `drawn to: ${taste.categories.map((id) => CATEGORY_NAMES[id]).join(", ")}` : "",
    taste.merchants.filter((merchant) => known.has(merchant.id)).length
      ? `merchants they chose (ids): ${taste.merchants.filter((merchant) => known.has(merchant.id)).map((merchant) => merchant.id).join(", ")}`
      : "",
    taste.styles.length ? `likes things that are: ${taste.styles.join(", ")}` : "",
  ].filter(Boolean);
  return lines.length ? `\n\nWhat NOVA has learned about this player's taste:\n- ${lines.join("\n- ")}` : "";
}

const clamp01 = (value: unknown) => Math.min(1, Math.max(0, Number(value) || 0));
const clean = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);

/** Check a model's answer and turn it into an Expedition the game can trust. */
export function finishExpedition(
  raw: RawExpedition,
  request: string,
  merchants: Merchant[],
  engine: Expedition["engine"],
  mode: CommerceMode,
): Expedition {
  const byId = new Map(merchants.map((merchant) => [merchant.id, merchant]));
  const category =
    CATEGORY_IDS.find((item) => item === raw.category) ?? keywordCategory(request, merchants);
  const seen = new Set<string>();
  const chosen = (raw.merchants ?? [])
    .flatMap((item) => {
      const merchant = byId.get(item?.id);
      if (!merchant || seen.has(merchant.id)) return [];
      seen.add(merchant.id);
      return [{ ...merchant, relevance: clamp01(item.relevance) }];
    })
    .slice(0, MERCHANTS_PER_PLAN);
  const shoppingGoal = clean(raw.shoppingGoal, 120);
  const budget = Number(raw.budget) > 0 ? Math.round(Number(raw.budget)) : parseBudget(request);

  // The gift plan. Dollar shares are divided here, from the weights, so they
  // always add up to the total; the model never does the arithmetic.
  const people = (raw.recipients ?? [])
    .filter((person) => clean(person?.name, 40))
    .slice(0, MAX_RECIPIENTS)
    .map((person, index) => ({
      id: `r${index + 1}`,
      name: clean(person.name, 40),
      interests: (person.interests ?? []).map((item) => clean(item, 24)).filter(Boolean).slice(0, 3),
      weight: Math.min(3, Math.max(1, Number(person.weight) || 2)),
      merchants: [...new Set(person.merchants ?? [])]
        .filter((id) => byId.has(id))
        .slice(0, MERCHANTS_PER_RECIPIENT),
    }));
  const weights = people.reduce((sum, person) => sum + person.weight, 0);
  let unshared = budget;
  const plan: Expedition["plan"] =
    shoppingGoal && people.length
      ? {
          total: budget || null,
          recipients: people.map(({ weight, ...person }, index) => {
            // The last person takes what is left, so rounding never loses a dollar.
            const share = !budget
              ? null
              : index === people.length - 1
                ? unshared
                : Math.round((budget * weight) / weights);
            if (share !== null) unshared -= share;
            return { ...person, share };
          }),
        }
      : null;
  // Everyone's merchants are looked into, most relevant first, within the cap.
  if (plan) {
    for (const person of plan.recipients) {
      for (const id of person.merchants) {
        if (seen.has(id)) continue;
        seen.add(id);
        chosen.push({ ...byId.get(id)!, relevance: 0.6 });
      }
    }
  }
  const limit = plan && plan.recipients.length > 1 ? MERCHANTS_PER_PLAN : MERCHANTS_PER_MISSION;
  // A person whose merchants fell outside the cap is not shown as covered by them.
  const kept = new Set(chosen.slice(0, limit).map((merchant) => merchant.id));
  if (plan) {
    for (const person of plan.recipients) {
      person.merchants = person.merchants.filter((id) => kept.has(id));
    }
  }

  return {
    id: `x-${Date.now().toString(36)}`,
    template: "forgotten-laboratory",
    request: request.slice(0, 300),
    title: clean(raw.title, 40).replace(/[.:]+$/, "") || "The Sonic Phantom",
    storyline:
      clean(raw.storyline, 240) ||
      "An abandoned acoustic research laboratory beneath the city has suddenly come back online.",
    shoppingGoal,
    budget: budget || null,
    // A pure adventure looks into no merchants at all.
    merchants: shoppingGoal ? chosen.slice(0, limit) : [],
    plan,
    briefing:
      clean(raw.briefing, 240) ||
      "Commander, the rift is open. Stay close, and try not to touch anything that glows red.",
    relic: "sonic-core",
    startedAt: new Date().toISOString(),
    engine,
    mode,
  };
}

// ---------------------------------------------------------------------------
// Keyword Game Master: used when no model is configured or none answers.
// ---------------------------------------------------------------------------

const CATEGORY_WORDS: Record<CategoryId, string[]> = {
  technology: ["tech", "headphone", "earbud", "audio", "speaker", "camera", "photo", "gaming", "game", "console", "laptop", "computer", "tablet", "phone", "gadget", "electronic", "keyboard", "monitor", "setup"],
  fashion: ["fashion", "cloth", "dress", "shoe", "sneaker", "jacket", "coat", "bag", "handbag", "jewel", "watch", "style", "wear", "luxury"],
  beauty: ["beauty", "makeup", "make-up", "skincare", "skin", "perfume", "fragrance", "hair", "spa", "self-care", "cosmetic"],
  outdoor: ["travel", "trip", "luggage", "suitcase", "outdoor", "hik", "camp", "ski", "sport", "adventure", "fitness", "bike"],
  home: ["home", "furniture", "decor", "kitchen", "cook", "candle", "cozy", "cosy", "lifestyle", "house", "bedding"],
};

const TITLES: Record<CategoryId, string> = {
  technology: "The Sonic Phantom",
  fashion: "The Velvet Syndicate",
  beauty: "The Eden Project",
  outdoor: "The Lost Expedition",
  home: "The Midnight Relic",
};

const ADVENTURE_ONLY = /surprise me|somewhere mysterious|an adventure|anything|no shopping/i;

function parseBudget(text: string) {
  const match =
    text.match(/(?:under|below|less than|up to|max(?:imum)?(?: of)?|budget(?: of| is)?|around|about|<)\s*\$?\s*(\d[\d,]*)/i) ??
    text.match(/\$\s*(\d[\d,]*)/);
  const value = match ? Number(match[1].replace(/,/g, "")) : 0;
  return value > 0 ? value : 0;
}

function keywordCategory(request: string, merchants: Merchant[]): CategoryId {
  const text = request.toLowerCase();
  const scores = CATEGORY_IDS.map((category) => {
    const words = CATEGORY_WORDS[category].filter((word) => text.includes(word)).length;
    const tags = merchants
      .filter((merchant) => merchant.category === category)
      .flatMap((merchant) => merchant.tags)
      .filter((tag) => text.includes(tag)).length;
    return { category, score: words * 2 + tags };
  }).sort((a, b) => b.score - a.score);
  return scores[0].score > 0 ? scores[0].category : "technology";
}

function keywordMerchants(request: string, merchants: Merchant[], category: CategoryId) {
  const text = request.toLowerCase();
  const scored = merchants
    .map((merchant) => {
      const hits = merchant.tags.filter((tag) => text.includes(tag)).length;
      return { merchant, score: hits * 2 + (merchant.category === category ? 1.5 : 0) };
    })
    .filter((item) => item.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, MERCHANTS_PER_MISSION);
  const top = scored[0]?.score ?? 1;
  return scored.map(({ merchant, score }) => ({
    ...merchant,
    relevance: Math.round((0.35 + 0.6 * (score / top)) * 100) / 100,
  }));
}

const PEOPLE =
  /\b(girlfriend|boyfriend|wife|husband|partner|fianc[ée]e?|mom|mum|mother|dad|father|parents|sister|brother|daughter|son|friend|boss|coworker|colleague|grandmother|grandma|grandfather|grandpa|grandparents|kids|children|niece|nephew|aunt|uncle|host|teacher)s?\b/gi;

/** The people a request names, each given the request's merchants in turn. */
function keywordRecipients(request: string, merchantIds: string[]) {
  const names = [...new Set((request.match(PEOPLE) ?? []).map((word) => word.toLowerCase()))];
  return names.slice(0, MAX_RECIPIENTS).map((name, index) => ({
    name: `your ${name}`,
    interests: [],
    weight: 2,
    merchants: merchantIds.length
      ? [merchantIds[index % merchantIds.length], merchantIds[(index + 1) % merchantIds.length]]
      : [],
  }));
}

/** The opening expedition, with no shopping attached. Needs no model. */
export function defaultExpedition(mode: CommerceMode): Expedition {
  return finishExpedition(
    {
      title: "The Sonic Phantom",
      storyline:
        "An abandoned acoustic research laboratory beneath the city has suddenly come back online, and something inside it is singing.",
      shoppingGoal: "",
      budget: 0,
      category: "technology",
      merchants: [],
      recipients: [],
      briefing:
        "Commander, that laboratory hasn't drawn power in about 170 years. Naturally, I want to know what woke it up.",
    },
    "",
    [],
    "keywords",
    mode,
  );
}

export function keywordExpedition(
  request: string,
  merchants: Merchant[],
  mode: CommerceMode,
): Expedition {
  const shopping = !ADVENTURE_ONLY.test(request);
  const category = keywordCategory(request, merchants);
  const picked = shopping ? keywordMerchants(request, merchants, category) : [];
  return finishExpedition(
    {
      title: shopping && picked.length ? TITLES[category] : "The Sonic Phantom",
      storyline:
        "An abandoned acoustic research laboratory beneath the city has suddenly come back online, and something inside it is singing.",
      shoppingGoal: shopping && picked.length ? request : "",
      budget: parseBudget(request),
      category,
      merchants: picked.map(({ id, relevance }) => ({ id, relevance })),
      recipients: shopping ? keywordRecipients(request, picked.map((merchant) => merchant.id)) : [],
      briefing:
        shopping && picked.length
          ? "Commander, the rift is open. You explore; I'll look into that shopping matter on the way and keep an eye on your budget."
          : "Commander, the rift is open. Stay close, and try not to touch anything that glows red.",
    },
    request,
    merchants,
    "keywords",
    mode,
  );
}
