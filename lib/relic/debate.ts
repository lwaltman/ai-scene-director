// The tribunal: NOVA and the Auditor argue, in front of the shopper, about
// what to buy. The argument is about the product: which kind of thing suits
// the person it is for, judged against the researched rules for that kind of
// product from the Axioms truth graph. Only when the truth graph has too
// little to say about the category does it fall back to arguing about which
// offer to use. They are two separate models with opposed briefs, and
// they argue about what the evidence means, never about what it is.
//
// Everything that is a fact is worked out here, in code, from what the
// commerce source and the truth graph returned: the two positions, the
// evidence each side may point at, and how much each piece of evidence
// weighs. A model only writes the sentence, must name the one piece of
// evidence it rests on, and may not state a number that is not in the
// evidence. A sentence that breaks those rules is replaced by a plain one
// built from the evidence itself.

import type { Offer, Signal, TruthPack } from "@/lib/relic/commerce-types";
import { ago, ended, money, offerConditions, offerHeadline, shortDate } from "@/lib/relic/offers";
import { PRIORITY_NAMES, SAVING_NAMES, type Taste, bestOffer, offerFit } from "@/lib/relic/taste";
import type { Expedition } from "@/lib/relic/types";

export type Side = "nova" | "auditor";
export const SIDE_NAMES: Record<Side, string> = { nova: "NOVA", auditor: "The Auditor" };
export const ROUNDS = 3;
/** In the short cut for a timed demonstration. */
export const DEMO_ROUNDS = 2;

export type Evidence = {
  id: string;
  kind: "store" | "offer" | "rule" | "taste";
  /** A few words, for the chip. */
  label: string;
  /** The fact, in full, as the source stated it. */
  text: string;
  /** The tool it came from. */
  source: string;
  /** How solid it is, 1 to 3: how recently and how thoroughly it was tested. */
  weight: 1 | 2 | 3;
};

export type Position =
  | {
      kind: "offer";
      signalId: string;
      offerRef: string;
      merchant: string;
      headline: string;
      evidence: string;
      /** How far it has been proven at checkout, 0 to 1. */
      proof: number;
    }
  /** A kind of product to buy, in plain words. */
  | { kind: "product"; headline: string }
  /** Rely on no code: nothing here is proven enough. */
  | { kind: "none"; headline: string };

export type DebateCase = {
  /** What is being argued over: which product to buy, or (failing that) which offer to use. */
  about: "product" | "offer";
  /** Who or what the choice is for, in a few words. */
  subject: string;
  /** The stores, best first, where the product can be bought: ids of the signals. */
  stores: string[];
  /**
   * Set when the argument was meant to be about what to buy and could not
   * be: why, in a sentence the shopper is shown.
   */
  fellBack?: string;
  /** For an argument about gifts: the stores that sell each side's gift. */
  sellers?: Record<Side, string[]>;
  goal: string;
  nova: Position;
  auditor: Position;
  evidence: Evidence[];
  /** True when the offers are simulated ones. */
  simulated: boolean;
};

export type Turn = {
  side: Side;
  text: string;
  /** The id of the evidence it rests on. */
  cite: string;
  engine: "claude" | "scripted";
};

export type Verdict = {
  winner: Side;
  position: Position;
  /** Rounds the shopper gave to each side. */
  rulings: Record<Side, number>;
  /** The points that carried it: the winner's statements in rounds they won. */
  carried: Turn[];
  /** True when the rounds were split evenly and the shopper chose between the two outright. */
  casting: boolean;
};

const DAY_MS = 24 * 3_600_000;
const daysSince = (iso: string | null) => {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  return Number.isNaN(then) ? null : Math.max(0, (Date.now() - then) / DAY_MS);
};

/** How far an offer has been proven at checkout, 0 to 1, from its own fields. */
export function proven(offer: Offer) {
  // An offer whose end date has passed proves nothing about today.
  if (offer.verified !== true || ended(offer)) return 0;
  const days = daysSince(offer.lastVerifiedAt);
  const fresh = days === null ? 0.5 : days <= 7 ? 1 : days <= 30 ? 0.7 : 0.4;
  return (offer.successRate ?? 0.5) * fresh;
}

function offerEvidence(merchant: string, offer: Offer, id: string, simulated: boolean): Evidence {
  const days = daysSince(offer.lastVerifiedAt);
  const facts = [
    `${merchant}: ${offer.title}`,
    ...offerConditions(offer),
    ...(offer.minimumSpend ? [] : ["no minimum spend stated"]),
    offer.verified === true
      ? `verified${offer.lastVerifiedAt ? ` ${ago(offer.lastVerifiedAt)} (${shortDate(offer.lastVerifiedAt)})` : ""}${offer.successRate !== null ? `, worked ${Math.round(offer.successRate * 100)}% of the time` : ""}`
      : offer.verified === false
        ? "not verified"
        : "no verification information",
  ];
  return {
    id,
    kind: "offer",
    label: `${merchant} · ${offerHeadline(offer)}`,
    text: facts.join("; "),
    source: simulated ? "simulated data" : "get_merchant_codes",
    weight: offer.verified === true && days !== null && days <= 7 ? 3 : offer.verified === true && (days === null || days <= 30) ? 2 : 1,
  };
}

/**
 * The case to be argued, or null when there is nothing to argue about (no
 * offers were found). NOVA stands for the offer that best suits what the
 * shopper said; the Auditor for the one most thoroughly proven, or for
 * relying on none.
 */
export function buildCase(
  expedition: Expedition | null,
  signals: Signal[],
  taste: Taste | null,
  truth: TruthPack | null,
): DebateCase | null {
  const found = signals.filter((signal) => signal.status === "detected" && signal.intel?.offers.length);
  if (!expedition || !found.length) return null;
  const simulated = found[0].intel!.source === "demo";
  const evidence: Evidence[] = [];
  const all: { signal: Signal; offer: Offer; id: string }[] = [];
  for (const signal of signals) {
    const intel = signal.intel;
    if (!intel) continue;
    const check = intel.verification;
    if (check && check.workingCount !== null && check.testedCount !== null) {
      evidence.push({
        id: `S${evidence.filter((item) => item.kind === "store").length + 1}`,
        kind: "store",
        label: `${signal.merchant.name} · checkout record`,
        text: `${signal.merchant.name}: ${check.workingCount} working ${check.workingCount === 1 ? "code" : "codes"}, ${check.testedCount} checkout tests on record${check.lastVerifiedAt ? `, last test ${shortDate(check.lastVerifiedAt)}` : ""}`,
        source: "get_merchant_verification",
        weight: check.testedCount >= 100 ? 3 : 2,
      });
    }
    for (const offer of intel.offers) {
      const id = `O${all.length + 1}`;
      all.push({ signal, offer, id });
    }
  }
  // NOVA's: the best fit for what the shopper said, at the most relevant store.
  const fit = (signal: Signal) => signal.merchant.relevance + (taste?.merchants.some((merchant) => merchant.id === signal.merchant.id) ? 0.15 : 0);
  // She does not stand for an offer whose end date has passed while there is one that has not.
  const current = (signal: Signal) => signal.intel!.offers.filter((offer) => !ended(offer));
  const order = [...found].sort((a, b) => fit(b) - fit(a));
  const lead = order.find((signal) => current(signal).length) ?? order[0];
  const mine = bestOffer(current(lead).length ? current(lead) : lead.intel!.offers, taste);
  const novaPick = all.find((item) => item.signal === lead && item.offer.ref === mine.ref) ?? all.find((item) => item.signal === lead)!;
  // The Auditor's: whatever has been proven most thoroughly, if anything has been proven more than hers.
  const rival = all.filter((item) => item !== novaPick).sort((a, b) => proven(b.offer) - proven(a.offer))[0];
  const auditorPick = rival && proven(rival.offer) > proven(novaPick.offer) ? rival : null;

  for (const item of [novaPick, auditorPick].filter((entry): entry is NonNullable<typeof entry> => entry !== null)) {
    evidence.push(offerEvidence(item.signal.merchant.name, item.offer, item.id, simulated));
  }
  if (truth?.status === "ok") {
    truth.laws.slice(0, 2).forEach((law, index) => {
      evidence.push({
        id: `R${index + 1}`,
        kind: "rule",
        label: `What matters · ${truth.category.replace(/-/g, " ")}`,
        text: law.text,
        source: "axioms_consult",
        weight: law.tier === "forged" ? 3 : 2,
      });
    });
  }
  const said = [
    taste?.priority ? `what matters most to them in a coupon: ${PRIORITY_NAMES[taste.priority].toLowerCase()}` : "",
    taste?.saving ? `how they like to save: ${SAVING_NAMES[taste.saving].toLowerCase()}` : "",
    expedition.budget !== null ? `budget ${money(expedition.budget)}` : "",
  ].filter(Boolean);
  if (said.length) {
    evidence.push({
      id: "T1",
      kind: "taste",
      label: "What the shopper said",
      text: `The shopper's own choices: ${said.join("; ")}`,
      source: "their choices in the chase",
      weight: 2,
    });
  }
  const position = (item: typeof novaPick): Position => ({
    kind: "offer",
    signalId: item.signal.id,
    offerRef: item.offer.ref,
    merchant: item.signal.merchant.name,
    headline: offerHeadline(item.offer),
    evidence: item.id,
    proof: proven(item.offer),
  });
  return {
    about: "offer",
    subject: expedition.shoppingGoal || expedition.request,
    stores: [],
    goal: expedition.shoppingGoal || expedition.request,
    nova: position(novaPick),
    auditor: auditorPick
      ? position(auditorPick)
      : { kind: "none", headline: "Rely on no code until one is tested again" },
    evidence,
    simulated,
  };
}

export const positionLine = (position: Position) =>
  position.kind === "offer" ? `${position.headline} at ${position.merchant}` : position.headline;

/**
 * What the model that sets up the argument returns: who it is for, and a
 * different gift for each side to argue for, each one something a store on
 * the list sells.
 */
export type GiftIdeas = {
  subject: string;
  nova: { product: string; store: string };
  auditor: { product: string; store: string };
};

/** Whether the gifts a model proposed may be argued over: two different ones, in plain words, each sold by a listed store. */
export function validIdeas(ideas: GiftIdeas | null, storeIds: string[]): ideas is GiftIdeas {
  if (!ideas) return false;
  const ok = (side: GiftIdeas["nova"]) =>
    typeof side?.product === "string" &&
    side.product.trim().length >= 3 &&
    side.product.length <= 48 &&
    // A kind of thing, not a price or a model number.
    !/\d|\$/.test(side.product) &&
    storeIds.includes(side.store);
  return (
    typeof ideas.subject === "string" &&
    ideas.subject.trim().length >= 3 &&
    ideas.subject.length <= 80 &&
    ok(ideas.nova) &&
    ok(ideas.auditor) &&
    ideas.nova.product.trim().toLowerCase() !== ideas.auditor.product.trim().toLowerCase()
  );
}

/** The few words a rule opens with, for showing it small. */
const opening = (text: string) => {
  const head = text.split(/ [—–-] |[.;:]/)[0].trim();
  return head.length > 64 ? `${head.slice(0, 62).trimEnd()}…` : head;
};

/**
 * The case about what to buy: a gift for each side, the researched rules the
 * truth graph has for each of the two (when it has any), who it is for,
 * what the shopper chose in this chase, and the stores that sell each.
 * Null when the truth graph has rules for neither gift: there would be
 * nothing but opinion to argue from.
 */
export function giftCase(
  expedition: Expedition,
  signals: Signal[],
  taste: Taste | null,
  ideas: GiftIdeas,
  rules: Record<Side, TruthPack | null>,
): DebateCase | null {
  const evidence: Evidence[] = [];
  for (const side of ["nova", "auditor"] as const) {
    const pack = rules[side];
    if (pack?.status !== "ok") continue;
    pack.laws.slice(0, 3).forEach((law, index) => {
      evidence.push({
        id: `${side === "nova" ? "A" : "B"}${index + 1}`,
        kind: "rule",
        label: `${pack.category.replace(/-/g, " ")}: ${opening(law.text)}`,
        text: `About ${ideas[side].product} (${pack.category.replace(/-/g, " ")}): ${law.text}`,
        source: "axioms_consult",
        weight: law.tier === "forged" ? 3 : 2,
      });
    });
  }
  if (!evidence.length) return null;
  if (expedition.plan?.recipients.length) {
    evidence.push({
      id: "G1",
      kind: "taste",
      label: "Who it is for",
      text: `The gift list: ${expedition.plan.recipients
        .map((person) => `${person.name}${person.interests.length ? ` (${person.interests.join(", ")})` : ""}${person.share !== null ? `, ${money(person.share)} of the budget` : ""}`)
        .join("; ")}`,
      source: "the shopper's request",
      weight: 2,
    });
  }
  const said = [
    taste?.styles.length ? `the kind of thing that fits: ${taste.styles.join(", ")}` : "",
    expedition.budget !== null ? `budget ${money(expedition.budget)}` : "",
  ].filter(Boolean);
  if (said.length) {
    evidence.push({
      id: "T1",
      kind: "taste",
      label: "What the shopper chose",
      text: `The shopper's own choices: ${said.join("; ")}`,
      source: taste?.styles.length ? "their choices in the chase" : "the shopper's request",
      weight: 2,
    });
  }
  // Where each can be bought.
  const sellers = { nova: [] as string[], auditor: [] as string[] };
  const listed = new Set<string>();
  for (const side of ["nova", "auditor"] as const) {
    const signal = signals.find((item) => item.id === ideas[side].store);
    if (!signal) continue;
    sellers[side].push(signal.id);
    if (listed.has(signal.id)) continue;
    listed.add(signal.id);
    const check = signal.intel?.verification;
    evidence.push({
      id: `S${listed.size}`,
      kind: "store",
      label: `${signal.merchant.name} · where to buy`,
      text: `${signal.merchant.name} sells ${signal.merchant.tags.slice(0, 5).join(", ")}${check && check.workingCount !== null && check.testedCount !== null ? `; ${check.workingCount} working ${check.workingCount === 1 ? "code" : "codes"}, ${check.testedCount} checkout tests on record` : ""}`,
      source: check ? "get_merchant_verification" : "the store list",
      weight: check && (check.testedCount ?? 0) >= 100 ? 3 : 2,
    });
  }
  return {
    about: "product",
    subject: ideas.subject.trim(),
    stores: signals.filter((signal) => signal.intel?.offers.length).map((signal) => signal.id),
    sellers,
    goal: expedition.shoppingGoal || expedition.request,
    nova: { kind: "product", headline: ideas.nova.product.trim() },
    auditor: { kind: "product", headline: ideas.auditor.product.trim() },
    evidence,
    simulated: signals.some((signal) => signal.intel?.source === "demo"),
  };
}

/** Every number a statement may contain: those in the evidence and the positions. */
function allowedNumbers(theCase: DebateCase) {
  const text = [...theCase.evidence.map((item) => item.text), positionLine(theCase.nova), positionLine(theCase.auditor), theCase.goal].join(" ");
  return new Set(text.replace(/,/g, "").match(/\d+(?:\.\d+)?/g) ?? []);
}

/** Whether a model's sentence may be shown: it cites real evidence and states no number of its own. */
export function admissible(theCase: DebateCase, text: string, cite: string) {
  if (!theCase.evidence.some((item) => item.id === cite)) return false;
  const said = text.trim();
  if (said.length < 12 || said.length > 260) return false;
  const allowed = allowedNumbers(theCase);
  return (said.replace(/,/g, "").match(/\d+(?:\.\d+)?/g) ?? []).every((number) => allowed.has(number));
}

/**
 * A plain statement built from the evidence, for when a model does not
 * answer in time or writes something inadmissible. It says only what the
 * evidence says.
 */
export function scriptedTurn(theCase: DebateCase, side: Side, round: number): Turn {
  const own = side === "nova" ? theCase.nova : theCase.auditor;
  const other = side === "nova" ? theCase.auditor : theCase.nova;
  const byId = (id: string) => theCase.evidence.find((item) => item.id === id);
  // About gifts: read out, in turn, a rule that bears on this side's gift, or failing that who it is for.
  if (theCase.about === "product") {
    const mine = theCase.evidence.filter((item) => item.kind === "rule" && item.id.startsWith(side === "nova" ? "A" : "B"));
    const rule = mine[round % Math.max(1, mine.length)] ?? byId("G1") ?? theCase.evidence[0];
    const lead = side === "nova" ? `I say ${own.headline}.` : `I say ${own.headline} instead.`;
    const words = rule.text.length > 170 ? `${rule.text.slice(0, 168).trimEnd()}…` : rule.text;
    return { side, text: `${lead} ${words}`, cite: rule.id, engine: "scripted" };
  }
  const ownOffer = own.kind === "offer" ? byId(own.evidence) : undefined;
  const otherOffer = other.kind === "offer" ? byId(other.evidence) : undefined;
  const store = theCase.evidence.find((item) => item.kind === "store");
  const taste = byId("T1");
  const rule = theCase.evidence.find((item) => item.kind === "rule");
  const options: (Evidence | undefined)[] =
    side === "nova" ? [ownOffer, taste ?? store, store ?? rule] : [otherOffer, ownOffer ?? store, store ?? rule];
  const cite = options[round % options.length] ?? options.find(Boolean) ?? theCase.evidence[0];
  const lead =
    side === "nova"
      ? ["Here is what I am standing on.", "And it is what they asked for.", "The record is on my side."][round % 3]
      : ["Read what it actually says.", "Mine is the one that was tested.", "The record does not flatter it."][round % 3];
  return { side, text: `${lead} ${cite.text}.`, cite: cite.id, engine: "scripted" };
}

/** The ruling: whoever the shopper sided with more often; the heavier evidence breaks a tie. */
/** Whether the rounds ruled on so far are split evenly between the two. */
export function evenSplit(rulings: Side[]) {
  return rulings.filter((side) => side === "nova").length === rulings.filter((side) => side === "auditor").length;
}

/**
 * The ruling. Whoever the shopper sided with in more rounds wins. An even
 * split is never settled behind the shopper's back: they are asked to choose
 * between the two outright, and `casting` is that choice.
 */
export function verdictOf(theCase: DebateCase, turns: Turn[], rulings: Side[], casting: Side | null = null): Verdict {
  const count: Record<Side, number> = { nova: 0, auditor: 0 };
  for (const side of rulings) count[side] += 1;
  if (casting && count.nova === count.auditor) {
    return {
      winner: casting,
      position: casting === "nova" ? theCase.nova : theCase.auditor,
      rulings: count,
      carried: turns.filter((turn, index) => turn.side === casting && rulings[Math.floor(index / 2)] === casting),
      casting: true,
    };
  }
  const weight = (side: Side) =>
    turns
      .filter((turn) => turn.side === side)
      .reduce((sum, turn) => sum + (theCase.evidence.find((item) => item.id === turn.cite)?.weight ?? 1), 0);
  // An even split goes to the position that is better proven at checkout, then to the heavier evidence.
  const proof = (position: Position) => (position.kind === "offer" ? position.proof : 0);
  const edge = proof(theCase.nova) - proof(theCase.auditor) || weight("nova") - weight("auditor");
  const winner: Side = count.nova !== count.auditor ? (count.nova > count.auditor ? "nova" : "auditor") : edge >= 0 ? "nova" : "auditor";
  const carried = turns.filter((turn, index) => turn.side === winner && rulings[Math.floor(index / 2)] === winner);
  return { winner, position: winner === "nova" ? theCase.nova : theCase.auditor, rulings: count, carried, casting: false };
}

/** Why NOVA's offer suits the shopper, from the offer's own fields. Used on the verdict. */
export function fitFor(theCase: DebateCase, signals: Signal[], taste: Taste | null, position: Position) {
  // For a product, where to buy it: the most thoroughly proven offer at the stores that carry it.
  if (position.kind === "product") {
    // The stores that sell the gift that won, if any of them has an offer; otherwise any store checked.
    const side: Side = position.headline === theCase.nova.headline ? "nova" : "auditor";
    const selling = (theCase.sellers?.[side] ?? []).filter((id) => signals.find((item) => item.id === id)?.intel?.offers.length);
    const options = (selling.length ? selling : theCase.stores)
      .map((id) => signals.find((item) => item.id === id))
      .filter((signal): signal is Signal => Boolean(signal?.intel?.offers.length))
      .map((signal) => {
        const offer = [...signal.intel!.offers].sort((a, b) => proven(b) - proven(a))[0];
        return { signal, offer };
      })
      .sort((a, b) => proven(b.offer) - proven(a.offer));
    const best = options[0];
    return best ? { ...best, reasons: offerFit(best.offer, taste).reasons } : null;
  }
  if (position.kind !== "offer") return null;
  const signal = signals.find((item) => item.id === position.signalId);
  const offer = signal?.intel?.offers.find((item) => item.ref === position.offerRef);
  return signal && offer ? { signal, offer, reasons: offerFit(offer, taste).reasons } : null;
}

// An offer that says it is for somewhere else is of no use here.
const ELSEWHERE = /\b(united kingdom|uk|australia|canada|europe|germany|france|india|new zealand|ireland)\b/i;

export type Deal = { signal: Signal; offer: Offer; proof: number; recommended: boolean };

/**
 * The deals for what won, best first: at the stores that sell the gift (or,
 * for an argument about offers, the offer that won), the offers most
 * thoroughly proven at checkout. Offers past their end date, and ones that
 * say they are for another country, are left out. Each store gives its best
 * one. Nothing is shown for a store with nothing usable.
 */
export function dealsFor(theCase: DebateCase, signals: Signal[], verdict: Verdict): Deal[] {
  const withOffers = (id: string) => signals.find((signal) => signal.id === id && signal.intel?.offers.length);
  const first =
    verdict.position.kind === "offer"
      ? [verdict.position.signalId]
      : verdict.position.kind === "product"
        ? (theCase.sellers?.[verdict.winner] ?? [])
        : [];
  const order = [...new Set([...first, ...theCase.stores, ...signals.map((signal) => signal.id)])];
  const deals: Deal[] = [];
  for (const id of order) {
    const signal = withOffers(id);
    if (!signal) continue;
    const usable = signal.intel!.offers.filter((offer) => !ended(offer) && !ELSEWHERE.test(offer.title));
    // The offer that won the argument is the one shown for its store.
    const won = verdict.position.kind === "offer" && verdict.position.signalId === id ? verdict.position.offerRef : null;
    const offer = usable.find((item) => item.ref === won) ?? [...usable].sort((a, b) => proven(b) - proven(a))[0];
    if (offer) deals.push({ signal, offer, proof: proven(offer), recommended: false });
  }
  // The stores that sell what won come first; among the rest, the better proven.
  const lead = deals.filter((deal) => first.includes(deal.signal.id));
  const rest = deals.filter((deal) => !first.includes(deal.signal.id)).sort((a, b) => b.proof - a.proof);
  const sorted = [...lead, ...rest].slice(0, 3);
  if (sorted[0]) sorted[0].recommended = true;
  return sorted;
}
