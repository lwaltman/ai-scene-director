// What NOVA has learned about how the player shops, from the treasure they
// took in the escape.
//
// Each pursuer wrecked throws three treasures, and there are five rounds of
// them: what draws the player, which merchant, what kind of thing, how they
// like to save, and what matters most in a coupon. A model writes each three
// from the choices before it. What a choice *means* is one of the fixed
// values here, so everything done with the answers (which merchants are
// looked into, which offer is shown first) is worked out in code, and no
// model ever states a fact about an offer.

import { CATEGORY_IDS, type CategoryId, type Offer } from "@/lib/relic/commerce-types";

export const ATTUNE_KINDS = ["category", "merchant", "style", "saving", "priority"] as const;
export type AttuneKind = (typeof ATTUNE_KINDS)[number];
export const ATTUNE_ROUNDS = ATTUNE_KINDS.length;

/** How the player likes a saving to arrive. */
export const SAVING_IDS = ["percent_off", "amount_off", "free_shipping"] as const;
export type SavingId = (typeof SAVING_IDS)[number];

/** What matters most to them in a coupon. */
export const PRIORITY_IDS = ["verified", "no_minimum", "biggest"] as const;
export type PriorityId = (typeof PRIORITY_IDS)[number];

export const SAVING_NAMES: Record<SavingId, string> = {
  percent_off: "A percentage off",
  amount_off: "Money off the total",
  free_shipping: "Free shipping",
};

export const PRIORITY_NAMES: Record<PriorityId, string> = {
  verified: "Codes that are known to work",
  no_minimum: "No minimum spend",
  biggest: "The biggest saving",
};

export const CATEGORY_NAMES: Record<CategoryId, string> = {
  technology: "Technology",
  fashion: "Fashion",
  beauty: "Beauty",
  outdoor: "Travel and outdoors",
  home: "Home",
};

/**
 * What to ask the Axioms truth graph about when the player has named no
 * product, only a category: one well-known kind of thing in it.
 */
export const TRUTH_TOPICS: Record<CategoryId, string> = {
  technology: "headphones",
  fashion: "running shoes",
  beauty: "skincare actives",
  outdoor: "luggage",
  home: "mattresses",
};

/**
 * The shopper's choices, as a question for the truth graph: the kind of
 * thing that fits. Which shop they chose says nothing about a product, and
 * how they like to save is about coupons, so both are left out. No personal
 * details.
 */
export function narrowing(picks: { kind: AttuneKind; label: string }[]) {
  const said = picks.filter((pick) => pick.kind === "style").map((pick) => pick.label.trim());
  return { said, question: said.join(", ").slice(0, 400) };
}

/**
 * The category a first-round choice belongs to. With a request the three
 * choices are kinds of thing within it, which may share a category, so a
 * choice's value is "category:kind" ("technology:headphones"); with none it
 * is the category alone.
 */
export function categoryOf(value: string | undefined): CategoryId | undefined {
  const id = value?.split(":")[0];
  return CATEGORY_IDS.find((category) => category === id);
}

/**
 * Who a request is for, when it is for someone else: the first person on the
 * gift list. The treasures ask about them, so that what is learned is about
 * the request in hand.
 */
export type Subject = { name: string; interests: string[] };

export function subjectOf(plan: { recipients: { name: string; interests: string[] }[] } | null | undefined): Subject | null {
  const person = plan?.recipients[0];
  if (!person?.name.trim()) return null;
  // As the player named them, in the middle of a sentence: "your brother".
  return { name: person.name.trim().replace(/^Your\b/, "your"), interests: person.interests.slice(0, 5) };
}

export type AttuneOption = {
  /** Two or three words, shown beside the treasure. */
  label: string;
  /** One line saying what it stands for. */
  detail: string;
  /** What choosing it means: a category, merchant id, style word, saving or priority. */
  value: string;
};

export type AttuneRound = {
  /** 0-based. */
  index: number;
  total: number;
  kind: AttuneKind;
  /** The question, in a few words. */
  question: string;
  /** What NOVA says as the treasures land. */
  line: string;
  options: AttuneOption[];
  /** True when the merchants on show are simulated ones. */
  simulated: boolean;
  engine: "claude" | "scripted";
};

export type AttunePick = {
  kind: AttuneKind;
  value: string;
  label: string;
  /** The labels of the two that were passed over. */
  passed: string[];
};

/** What the server answers: the next comparison, or the closing words. */
export type AttuneResponse =
  | { round: AttuneRound }
  | { done: { summary: string; line: string; engine: "claude" | "scripted" } };

export type Taste = {
  /** Most recently chosen first. */
  categories: CategoryId[];
  merchants: { id: string; name: string }[];
  styles: string[];
  saving: SavingId | null;
  priority: PriorityId | null;
  /** One sentence about the player, in the second person. */
  summary: string;
  attunedAt: string;
};

export const NO_TASTE: Taste = {
  categories: [],
  merchants: [],
  styles: [],
  saving: null,
  priority: null,
  summary: "",
  attunedAt: "",
};

const front = <T>(items: T[], item: T, same: (a: T, b: T) => boolean, keep: number) =>
  [item, ...items.filter((other) => !same(other, item))].slice(0, keep);

/** The taste after one more choice. Later choices come first; older ones are kept behind them. */
export function withPick(taste: Taste | null, pick: AttunePick): Taste {
  const next: Taste = { ...(taste ?? NO_TASTE), attunedAt: new Date().toISOString() };
  if (pick.kind === "category") {
    const category = categoryOf(pick.value);
    if (category) next.categories = front(next.categories, category, (a, b) => a === b, 3);
  } else if (pick.kind === "merchant") {
    next.merchants = front(next.merchants, { id: pick.value, name: pick.label }, (a, b) => a.id === b.id, 4);
  } else if (pick.kind === "style") {
    next.styles = front(next.styles, pick.value, (a, b) => a === b, 4);
  } else if (pick.kind === "saving") {
    next.saving = SAVING_IDS.find((id) => id === pick.value) ?? next.saving;
  } else {
    next.priority = PRIORITY_IDS.find((id) => id === pick.value) ?? next.priority;
  }
  next.summary = describeTaste(next);
  return next;
}

/** The taste in one plain sentence, from its own fields. Used until a model writes a better one. */
export function describeTaste(taste: Taste) {
  const parts: string[] = [];
  if (taste.categories.length) parts.push(`you are drawn to ${CATEGORY_NAMES[taste.categories[0]].toLowerCase()}`);
  if (taste.styles.length) parts.push(`you like things that are ${taste.styles[0]}`);
  if (taste.saving) parts.push(`you would rather save through ${SAVING_NAMES[taste.saving].toLowerCase()}`);
  if (taste.priority) parts.push(`what matters most is ${PRIORITY_NAMES[taste.priority].toLowerCase()}`);
  if (!parts.length) return "";
  const sentence = parts.length > 1 ? `${parts.slice(0, -1).join(", ")}, and ${parts[parts.length - 1]}` : parts[0];
  return `${sentence.charAt(0).toUpperCase()}${sentence.slice(1)}.`;
}

const clean = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);

/** A taste that arrived over the network, kept only where it is well formed. */
export function cleanTaste(raw: unknown): Taste | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as Partial<Taste>;
  const taste: Taste = {
    categories: (Array.isArray(value.categories) ? value.categories : [])
      .filter((id): id is CategoryId => CATEGORY_IDS.includes(id as CategoryId))
      .slice(0, 3),
    merchants: (Array.isArray(value.merchants) ? value.merchants : [])
      .map((item) => ({ id: clean(item?.id, 60), name: clean(item?.name, 40) }))
      .filter((item) => item.id)
      .slice(0, 4),
    styles: (Array.isArray(value.styles) ? value.styles : []).map((item) => clean(item, 24)).filter(Boolean).slice(0, 4),
    saving: SAVING_IDS.find((id) => id === value.saving) ?? null,
    priority: PRIORITY_IDS.find((id) => id === value.priority) ?? null,
    summary: clean(value.summary, 240),
    attunedAt: clean(value.attunedAt, 40),
  };
  const known = taste.categories.length || taste.merchants.length || taste.styles.length || taste.saving || taste.priority;
  return known ? taste : null;
}

const SHIPPING = /free\s+(\w+\s+)?(shipping|delivery)/i;

/**
 * How well an offer suits the way the player said they like to save. Every
 * reason is read from the offer's own fields: this decides only which offer
 * is shown first, and never changes or adds to what an offer says.
 */
export function offerFit(offer: Offer, taste: Taste | null) {
  const reasons: string[] = [];
  let score = 0;
  if (!taste) return { score, reasons };
  if (taste.saving === "percent_off" && offer.percentOff) {
    score += 2;
    reasons.push("a percentage off, as you prefer");
  } else if (taste.saving === "amount_off" && offer.amountOff) {
    score += 2;
    reasons.push("money off the total, as you prefer");
  } else if (taste.saving === "free_shipping" && SHIPPING.test(offer.title)) {
    score += 2;
    reasons.push("free shipping, as you prefer");
  }
  if (taste.priority === "verified") {
    if (offer.verified === true) {
      score += 3;
      reasons.push("verified, which you said matters most");
    } else {
      score -= 2;
    }
  } else if (taste.priority === "no_minimum") {
    if (!offer.minimumSpend) {
      score += 3;
      reasons.push("no minimum spend, which you said matters most");
    } else {
      score -= 2;
    }
  } else if (taste.priority === "biggest") {
    // Only like is compared with like: a percentage with a percentage.
    score += Math.min(3, (offer.percentOff ?? 0) / 10) + Math.min(3, (offer.amountOff ?? 0) / 20);
  }
  return { score, reasons };
}

/** The offer to show first: the best fit, or the first the source listed when nothing is known. */
export function bestOffer(offers: Offer[], taste: Taste | null) {
  let best = offers[0];
  let bestScore = best ? offerFit(best, taste).score : 0;
  for (const offer of offers.slice(1)) {
    const { score } = offerFit(offer, taste);
    if (score > bestScore) {
      best = offer;
      bestScore = score;
    }
  }
  return best;
}
