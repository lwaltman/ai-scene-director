// The concierge reads a shopper's intent, or a typed direction, against the
// catalogue and decides how the boulevard should respond.
//
// This file holds the parts that do not need a model: the instructions, the
// output schema, the checks applied to whatever a model returns, and a
// keyword-based concierge used when no model answers in time. A model may
// only choose among products the provider returned; it never supplies a
// price, a merchant, an offer or a code.

import { estimateSavings, offerHeadline } from "@/lib/boulevard/savings";
import {
  CATEGORY_IDS,
  COMPANION_MOODS,
  type CategoryId,
  type ConciergeTurn,
  type Product,
  type SceneId,
  type SnowLevel,
} from "@/lib/boulevard/types";

export type ConciergeRequest = {
  /** The opening shopping intent. */
  intent?: string;
  /** A later typed direction, e.g. "take me to the beauty atelier". */
  direction?: string;
  state?: {
    scene?: SceneId;
    intent?: string;
    budget?: number | null;
    bag?: string[];
    visited?: string[];
  };
};

/** What a model is asked to return. Flat, so both providers handle it. */
export type RawTurn = {
  narration: string;
  updatesShopper: boolean;
  recipient: string;
  budget: number;
  interests: string[];
  relevance: Record<CategoryId, number>;
  picks: string[];
  goto: string;
  reveal: string;
  atmosphere: string;
  snow: string;
  mood: string;
  branchScene: string;
  branchLine: string;
};

const SCENE_NAMES: Record<CategoryId, string> = {
  fashion: "the Fashion House",
  beauty: "the Beauty Atelier",
  technology: "the Technology Gallery",
  travel: "the Winter Escape",
  gifts: "the Curated Gift Room",
};

const score = { type: "number", description: "0 to 1." };

export const TURN_SCHEMA = {
  type: "object",
  properties: {
    narration: { type: "string", description: "One sentence, at most 24 words." },
    updatesShopper: {
      type: "boolean",
      description:
        "True when this message says who the gift is for, what they like, or a budget.",
    },
    recipient: { type: "string", description: "Who the gifts are for, or empty." },
    budget: { type: "number", description: "Dollars, or 0 when none was given." },
    interests: { type: "array", items: { type: "string" } },
    relevance: {
      type: "object",
      properties: {
        fashion: score,
        beauty: score,
        technology: score,
        travel: score,
        gifts: score,
      },
      required: [...CATEGORY_IDS],
      additionalProperties: false,
    },
    picks: { type: "array", items: { type: "string" } },
    goto: { type: "string", enum: ["", "boulevard", ...CATEGORY_IDS] },
    reveal: { type: "string" },
    atmosphere: { type: "string" },
    snow: { type: "string", enum: ["", "light", "steady", "heavy"] },
    mood: { type: "string", enum: ["", ...COMPANION_MOODS] },
    branchScene: { type: "string", enum: ["", ...CATEGORY_IDS] },
    branchLine: { type: "string" },
  },
  required: [
    "narration",
    "updatesShopper",
    "recipient",
    "budget",
    "interests",
    "relevance",
    "picks",
    "goto",
    "reveal",
    "atmosphere",
    "snow",
    "mood",
    "branchScene",
    "branchLine",
  ],
  additionalProperties: false,
};

export const INSTRUCTIONS = `You are the concierge of Midnight Holiday Boulevard, a luxury holiday shopping street at night, shown to the shopper as live video. The street has five storefronts: fashion (the Fashion House), beauty (the Beauty Atelier), technology (the Technology Gallery), travel (the Winter Escape) and gifts (the Curated Gift Room).

You receive tonight's catalogue as JSON, the shopper's message, and the current state. The message is either their opening shopping intent or a later direction typed while they look around. Return one JSON object.

The catalogue is the only source of commerce facts. Use product ids exactly as given. Never state or imply a price, discount, merchant, promo code or product that is not in the catalogue, and never put a promo code in any field.

Fields:
- narration: one warm, plain sentence of at most 24 words, said to the shopper, about what you did or found. Name storefronts by their names. Mention an offer only as the catalogue words it.
- updatesShopper: true when the message tells you who the gift is for, what they like, or a budget. Opening intents are always true. False for directions that only move around or change the weather.
- recipient, interests, budget: who the gifts are for, two to five short interests, and the budget in dollars (0 when none is given). When updatesShopper is false, return the values from the state.
- relevance: for each storefront, 0 to 1, how well its products suit this shopper. Spread the scores: one or two storefronts near 0.9, the poor fits near 0.2.
- picks: up to four product ids, best first, that suit the shopper and cost no more than the budget. Prefer products with a verified offer when two suit equally. Empty when updatesShopper is false.
- goto: the storefront to move to when the message asks to go somewhere ("take me to the beauty atelier" gives "beauty"; "back to the street" gives "boulevard"). Otherwise "".
- reveal: one product id when the message asks about a specific product or kind of product ("show me the camera"). Otherwise "". When you set reveal, set goto to that product's category.
- atmosphere: only when the message asks to change the weather or the light. One sentence of 10 to 25 words for the video model, in present tense, describing only what is visibly there, with the changed thing as the subject ("Thick snow falls heavily across the whole street, settling on the lamp posts and awnings."). No negation, no mood words such as "magical" or "cinematic", no sign text, no camera directions. Otherwise "".
- snow: "light", "steady" or "heavy" when the message changes how much snow falls. Otherwise "".
- mood: how the shopper's small companion, a white fox who floats beside them on the street, reacts to this turn. "excited" when you found something that suits the shopper or has an offer, "celebrate" for a clear saving or a perfect match, "curious" when the request is vague or you found nothing fitting, "happy" for a pleasant change such as the weather. Use "" when the turn only moves around.
- branchScene and branchLine: one related discovery in a different storefront from the top pick's, for after the shopper adds something to their bag. branchLine is one sentence of at most 18 words that connects it to the shopper ("She travels: the Winter Escape has a cabin case with an offer tonight."). Use "" for both when updatesShopper is false.`;

type Entry = {
  id: string;
  category: CategoryId;
  name: string;
  merchant: string;
  price: number;
  tags: string[];
  offer: string;
};

/** The catalogue as the model sees it: facts only, and no codes. */
export function catalogueForModel(products: Product[]): Entry[] {
  return products.map((product) => ({
    id: product.id,
    category: product.category,
    name: product.name,
    merchant: product.merchant,
    price: product.price,
    tags: product.tags,
    offer: product.offer
      ? `${product.offer.title} (${product.offer.verification.status})`
      : "none found",
  }));
}

export function userMessageFor(request: ConciergeRequest, products: Product[]) {
  const message = request.direction?.trim() || request.intent?.trim() || "";
  const kind = request.direction?.trim() ? "Direction" : "Opening intent";
  return `Catalogue:\n${JSON.stringify(catalogueForModel(products))}\n\nState:\n${JSON.stringify(
    request.state ?? {},
  )}\n\n${kind}: ${message}`;
}

const clamp01 = (value: unknown) => Math.min(1, Math.max(0, Number(value) || 0));

/**
 * Turn a model's answer into a ConciergeTurn the app can trust: only real
 * product ids, picks inside the budget, scores in range, and a branch that
 * leads somewhere with products.
 */
export function finishTurn(
  raw: RawTurn,
  request: ConciergeRequest,
  products: Product[],
  engine: ConciergeTurn["engine"],
): ConciergeTurn {
  const byId = new Map(products.map((product) => [product.id, product]));
  const opening = !request.direction?.trim();
  const updates = opening || raw.updatesShopper === true;

  const stated = Number(raw.budget) > 0 ? Math.round(Number(raw.budget)) : null;
  const budget = updates ? stated : null;
  const ceiling = budget ?? request.state?.budget ?? null;

  const picks = updates
    ? [...new Set(raw.picks ?? [])]
        .filter((id) => byId.has(id))
        .filter((id) => ceiling === null || byId.get(id)!.price <= ceiling)
        .slice(0, 4)
    : [];

  const reveal = byId.has(raw.reveal) ? raw.reveal : null;
  const scenes: string[] = ["boulevard", ...CATEGORY_IDS];
  let goto = scenes.includes(raw.goto) ? (raw.goto as SceneId) : null;
  if (reveal) goto = byId.get(reveal)!.category;

  const relevance = updates
    ? (Object.fromEntries(
        CATEGORY_IDS.map((category) => [category, clamp01(raw.relevance?.[category])]),
      ) as Record<CategoryId, number>)
    : null;

  const topCategory = picks.length ? byId.get(picks[0])!.category : null;
  const branchScene = CATEGORY_IDS.find((category) => category === raw.branchScene);
  const branch =
    updates &&
    branchScene &&
    branchScene !== topCategory &&
    raw.branchLine?.trim() &&
    products.some((product) => product.category === branchScene)
      ? { scene: branchScene, line: raw.branchLine.trim().slice(0, 160) }
      : null;

  const snow = ["light", "steady", "heavy"].includes(raw.snow)
    ? (raw.snow as SnowLevel)
    : null;

  const mood = COMPANION_MOODS.find((item) => item === raw.mood) ?? null;

  return {
    narration: (raw.narration ?? "").trim().slice(0, 220),
    recipient: (raw.recipient ?? "").trim().slice(0, 80),
    budget,
    interests: (raw.interests ?? []).map((item) => String(item).trim()).filter(Boolean).slice(0, 5),
    relevance,
    picks,
    goto,
    reveal,
    atmosphere: (raw.atmosphere ?? "").trim().slice(0, 240),
    snow,
    mood,
    branch,
    engine,
  };
}

// ---------------------------------------------------------------------------
// Keyword concierge: used when no model is configured or none answers.
// ---------------------------------------------------------------------------

const CATEGORY_WORDS: Record<CategoryId, string[]> = {
  fashion: ["fashion", "style", "clothes", "clothing", "wear", "dress", "handbag", "bag", "jewel", "pearl", "scarf", "cashmere", "chic", "elegant"],
  beauty: ["beauty", "makeup", "make-up", "skincare", "skin", "perfume", "fragrance", "spa", "self-care", "pamper", "atelier"],
  technology: ["tech", "technology", "gadget", "camera", "photo", "photography", "headphone", "music", "audio", "tablet", "gaming", "gallery"],
  travel: ["travel", "trip", "flight", "luggage", "suitcase", "ski", "skiing", "mountain", "adventure", "outdoors", "weekend", "escape", "hiking"],
  gifts: ["gift room", "curated", "cozy", "cosy", "home", "candle", "kids", "child", "teddy", "host", "stocking", "keepsake", "decor", "small"],
};

function parseBudget(text: string) {
  const match =
    text.match(/(?:under|below|less than|up to|max(?:imum)?(?: of)?|budget(?: of| is)?|around|about|<)\s*\$?\s*(\d[\d,]*)/i) ??
    text.match(/\$\s*(\d[\d,]*)/);
  const value = match ? Number(match[1].replace(/,/g, "")) : 0;
  return value > 0 ? value : 0;
}

function parseRecipient(text: string) {
  const match = text.match(
    /\b(?:for|to)\s+(?:my\s+|a\s+|an\s+|the\s+)?(girlfriend|boyfriend|wife|husband|partner|fianc[ée]e?|mom|mum|mother|dad|father|sister|brother|daughter|son|friend|boss|coworker|colleague|grandmother|grandma|grandfather|grandpa|kids|children|niece|nephew|aunt|uncle|host|teacher)\b/i,
  );
  return match ? `your ${match[1].toLowerCase()}` : "";
}

export function keywordTurn(request: ConciergeRequest, products: Product[]): ConciergeTurn {
  const direction = request.direction?.trim() ?? "";
  const text = (direction || request.intent || "").toLowerCase();
  const opening = !direction;

  const budget = parseBudget(text);
  const recipient = parseRecipient(text);
  const names = (list: CategoryId[]) => list.map((category) => SCENE_NAMES[category]);

  // Score each product by its tags and its category's words.
  const productScore = (product: Product) => {
    const tagHits = product.tags.filter((tag) => text.includes(tag.toLowerCase())).length;
    const categoryHits = CATEGORY_WORDS[product.category].filter((word) => text.includes(word)).length;
    const nameHit = product.name
      .toLowerCase()
      .split(/\s+/)
      .some((word) => word.length > 4 && text.includes(word));
    return tagHits * 2 + categoryHits + (nameHit ? 3 : 0);
  };
  const scores = new Map(products.map((product) => [product.id, productScore(product)]));

  const raw = Object.fromEntries(
    CATEGORY_IDS.map((category) => {
      const words = CATEGORY_WORDS[category].filter((word) => text.includes(word)).length;
      const best = Math.max(
        0,
        ...products.filter((product) => product.category === category).map((product) => scores.get(product.id) ?? 0),
      );
      return [category, words * 1.5 + best];
    }),
  ) as Record<CategoryId, number>;
  const top = Math.max(...Object.values(raw));
  const relevance = Object.fromEntries(
    CATEGORY_IDS.map((category) => [
      category,
      // No signal at all: treat every storefront as a fair fit.
      top === 0 ? 0.5 : 0.2 + 0.75 * (raw[category] / top),
    ]),
  ) as Record<CategoryId, number>;

  const ceiling = budget || request.state?.budget || null;
  const ranked = products
    .filter((product) => ceiling === null || product.price <= ceiling)
    .map((product) => ({
      product,
      rank:
        (scores.get(product.id) ?? 0) +
        relevance[product.category] +
        (product.offer?.verification.status === "verified" ? 0.5 : 0),
    }))
    .sort((a, b) => b.rank - a.rank);

  // Directions: where to go, what to show, how the weather changes.
  let goto: string = "";
  let reveal = "";
  let atmosphere = "";
  let snow = "";
  if (direction) {
    if (/\b(back|street|boulevard|outside|leave)\b/.test(text)) goto = "boulevard";
    const named = CATEGORY_IDS.find((category) =>
      [category, ...CATEGORY_WORDS[category].slice(0, 4)].some((word) => text.includes(word)),
    );
    const moving = /\b(take|go|walk|visit|enter|show|see|open|head|step)\b/.test(text);
    if (named && moving) goto = named;
    const asked = ranked.find((entry) => (scores.get(entry.product.id) ?? 0) >= 3);
    if (asked && /\b(show|see|reveal|find|about|look)\b/.test(text)) {
      reveal = asked.product.id;
    }
    if (/snow|blizzard|flurr/.test(text)) {
      if (/less|light|lighter|gentle|stop|ease|calm/.test(text)) {
        snow = "light";
        atmosphere = "A few fine snowflakes drift slowly down through the warm light of the lamp posts.";
      } else {
        snow = "heavy";
        atmosphere = "Thick snow falls heavily across the whole street, settling on the lamp posts and awnings.";
      }
    } else if (/brighter|more light|golden|glow|warmer/.test(text)) {
      atmosphere = "Every string light and lamp post along the street glows brighter, flooding the wet pavement with golden light.";
    } else if (/fog|mist/.test(text)) {
      atmosphere = "A low bank of pale mist drifts along the wet pavement between the shop windows.";
    }
  }

  const updates = opening || budget > 0 || Boolean(recipient) || top > 0 && !goto && !atmosphere;
  const picks = updates ? ranked.slice(0, 4).map((entry) => entry.product.id) : [];
  const order = [...CATEGORY_IDS].sort((a, b) => relevance[b] - relevance[a]);
  const topPick = ranked[0]?.product;
  const branchScene =
    order.find((category) => category !== topPick?.category && ranked.some((entry) => entry.product.category === category)) ?? "";
  const branchProduct = ranked.find((entry) => entry.product.category === branchScene)?.product;
  const branchSaving = branchProduct ? estimateSavings(branchProduct.price, branchProduct.offer) : null;

  let narration: string;
  if (reveal) {
    narration = `Here is the ${products.find((product) => product.id === reveal)!.name}.`;
  } else if (goto === "boulevard") {
    narration = "Back out to the boulevard.";
  } else if (goto) {
    narration = `This way to ${SCENE_NAMES[goto as CategoryId]}.`;
  } else if (atmosphere) {
    narration = "As you wish. Watch the street.";
  } else {
    const lit = names(order.slice(0, 2));
    narration = `${recipient ? `For ${recipient}, ` : ""}${lit[0]} and ${lit[1]} suit you best tonight${
      ceiling ? `, with picks under $${ceiling}` : ""
    }.`;
    narration = narration.charAt(0).toUpperCase() + narration.slice(1);
  }

  return finishTurn(
    {
      narration,
      updatesShopper: updates,
      recipient,
      budget,
      interests: order.slice(0, 2).map((category) => category),
      relevance,
      picks,
      goto,
      reveal,
      atmosphere,
      snow,
      mood: picks.length && updates ? "excited" : atmosphere || snow ? "happy" : "",
      branchScene,
      branchLine: branchProduct
        ? `${SCENE_NAMES[branchScene as CategoryId].replace(/^t/, "T")} has the ${branchProduct.name}${
            branchProduct.offer && branchSaving !== null
              ? `, ${offerHeadline(branchProduct.offer)} tonight`
              : ""
          }.`
        : "",
    },
    request,
    products,
    "keywords",
  );
}
