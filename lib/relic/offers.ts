// Deterministic reading of offers: headlines, conditions and signal strength.
// No model writes any of this.

import type { MerchantIntel, Offer } from "@/lib/relic/commerce-types";

export const money = (value: number) =>
  `$${value.toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(value) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;

/** What the offer gives, in a few words, from its own fields. */
export function offerHeadline(offer: Offer) {
  if (offer.percentOff) return `${offer.percentOff}% off`;
  if (offer.amountOff) return `${money(offer.amountOff)} off`;
  return offer.title;
}

/** Whether the end date the source gives for an offer has passed. */
export function ended(offer: Offer, now = Date.now()) {
  if (!offer.endsOn) return false;
  const end = new Date(offer.endsOn).getTime();
  // The whole of the last day counts.
  return !Number.isNaN(end) && end + 24 * 3_600_000 < now;
}

/** The conditions the source states, as short lines. */
export function offerConditions(offer: Offer) {
  const lines: string[] = [];
  if (offer.minimumSpend) lines.push(`Minimum spend ${money(offer.minimumSpend)}`);
  if (offer.storewide === true) lines.push("Applies storewide");
  if (offer.storewide === false) lines.push("Selected items only");
  // An end date that has gone by is said to have gone by.
  if (offer.endsOn) lines.push(`${ended(offer) ? "Ended" : "Ends"} ${shortDate(offer.endsOn)}`);
  return lines;
}

export function shortDate(iso: string) {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function ago(iso: string | null, now = Date.now()) {
  if (!iso) return null;
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return null;
  const hours = Math.max(0, (now - then) / 3_600_000);
  if (hours < 1) return "under an hour ago";
  if (hours < 24) return `${Math.round(hours)}h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? "yesterday" : `${days} days ago`;
}

/** How the offer's verification reads, without claiming more than is known. */
export function verificationLine(offer: Offer) {
  if (offer.verified === true) {
    const when = ago(offer.lastVerifiedAt);
    const rate =
      offer.successRate !== null ? ` · worked ${Math.round(offer.successRate * 100)}% of the time` : "";
    return `Verified${when ? ` ${when}` : ""}${rate}`;
  }
  if (offer.verified === false) return "Not verified";
  return "No verification information";
}

const RECENT_MS = 7 * 24 * 3_600_000;

/**
 * Signal strength, 0 to 100. Half is how well the merchant fits the mission
 * (the Game Master's relevance). Half is how much commerce information came
 * back: any offer at all (20), a verified offer (15), a measured success
 * rate (7.5), and a verification within the last week (7.5). It says how
 * much there is to look at. It is not a chance that a code will work.
 */
export function signalStrength(relevance: number, intel: MerchantIntel | null, now = Date.now()) {
  const offers = intel?.offers ?? [];
  let data = 0;
  if (offers.length) data += 20;
  if (offers.some((offer) => offer.verified === true)) data += 15;
  if (offers.some((offer) => offer.successRate !== null)) data += 7.5;
  if (
    offers.some(
      (offer) =>
        offer.lastVerifiedAt && now - new Date(offer.lastVerifiedAt).getTime() < RECENT_MS,
    )
  ) {
    data += 7.5;
  }
  return Math.round(Math.min(1, Math.max(0, relevance)) * 50 + data);
}
