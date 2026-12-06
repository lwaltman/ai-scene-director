// What the interface says that is not written by a model: the current
// objective, and NOVA's reading of the offers found. Lines about offers are
// assembled from the offer's own fields, so NOVA cannot claim something the
// commerce source did not say.

import { money, offerHeadline } from "@/lib/relic/offers";
import { type Taste, bestOffer, offerFit } from "@/lib/relic/taste";
import { NODES_NEEDED, type Progress } from "@/lib/relic/store";
import type { Expedition, NovaMood, RoomId, Signal } from "@/lib/relic/types";

export function objective(expedition: Expedition | null, progress: Progress, room: RoomId) {
  if (!expedition) return "Step into the rift, or choose an expedition at the board";
  if (!progress.entered) return "Enter the rift";
  if (!progress.powered) {
    return `Restore the power: ${progress.nodes.length}/${NODES_NEEDED} energy nodes`;
  }
  if (!progress.guardianDown) {
    return room === "arena" ? "Defeat the Sentinel Guardian" : "Enter the sealed chamber";
  }
  if (!progress.relic) return "Recover the relic";
  return "Return to the Guild";
}

/**
 * The merchants with offers worth showing, best fit for the request first. A
 * merchant whose treasure the player chose in the escape comes ahead of one of the same
 * relevance.
 */
export function offersFound(signals: Signal[], taste: Taste | null = null) {
  const liked = new Set(taste?.merchants.map((merchant) => merchant.id));
  const rank = (signal: Signal) => signal.merchant.relevance + (liked.has(signal.merchant.id) ? 0.15 : 0);
  return signals
    .filter((signal) => signal.status === "detected" && signal.intel)
    .sort((a, b) => rank(b) - rank(a));
}

export function novaOnOffers(
  expedition: Expedition | null,
  signals: Signal[],
  looking: boolean,
  taste: Taste | null = null,
): { mood: NovaMood; line: string } {
  if (!expedition?.merchants.length) {
    return {
      mood: "celebrating",
      line: "No shopping on this run, Commander, just the relic. Ask me at the board whenever you want me to look into something.",
    };
  }
  if (looking) {
    return { mood: "scanning", line: "I'm still raising the merchants. Give me a moment." };
  }
  const found = offersFound(signals, taste);
  if (!found.length) {
    const failed = signals.find((signal) => signal.status === "failed");
    return {
      mood: "skeptical",
      line: failed
        ? `I couldn't read the merchants this time: ${failed.failure?.message ?? "no answer"} The relic is still ours.`
        : "I looked, and none of those merchants has an offer right now. I won't invent one. The relic is still ours.",
    };
  }
  const signal = found[0];
  // Of this merchant's offers, the one that suits how the player likes to save.
  const offer = bestOffer(signal.intel!.offers, taste);
  const fit = offerFit(offer, taste).reasons[0];
  const headline = offerHeadline(offer);
  const name = signal.merchant.name;
  const budget = expedition.budget;
  if (offer.minimumSpend && budget !== null && offer.minimumSpend > budget) {
    return {
      mood: "skeptical",
      line: `This relic came with commercial intelligence: ${headline} at ${name}. But it needs a ${money(offer.minimumSpend)} minimum spend, above your ${money(budget)} budget. Not every shiny object is treasure.`,
    };
  }
  if (offer.verified !== true) {
    return {
      mood: "skeptical",
      line: `I found ${headline} at ${name}, but ${
        offer.verified === false ? "it has not been verified" : "there is no verification on record"
      }. Treat it with care.`,
    };
  }
  if (offer.minimumSpend) {
    return {
      mood: "idle",
      line: `Commercial intelligence, Commander: ${headline} at ${name}, verified. It has a ${money(offer.minimumSpend)} minimum spend, so it only helps if you were spending that anyway.`,
    };
  }
  return {
    mood: "celebrating",
    line: `Interesting. This relic contains commercial intelligence: ${headline} at ${name}, verified.${
      fit ? ` It is ${fit}.` : ""
    } That one is worth keeping.`,
  };
}
