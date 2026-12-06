// Savings maths. Pure functions, so the HUD, the cards and the bag all agree.

import type { CategoryId, Offer, Product } from "@/lib/boulevard/types";

/**
 * What an offer would take off one product bought on its own, in dollars.
 * Null means it cannot be worked out: free shipping has no known value, and a
 * minimum-spend offer does not apply to a cheaper single item.
 */
export function estimateSavings(price: number, offer: Offer | null) {
  if (!offer) return null;
  if (offer.minSpend > 0 && price < offer.minSpend) return null;
  if (offer.kind === "percent") return roundCents((price * offer.value) / 100);
  if (offer.kind === "amount") return Math.min(price, offer.value);
  return null;
}

/** Why a product's offer has no estimate, for the reveal card. */
export function savingsNote(price: number, offer: Offer | null) {
  if (!offer) return "No current offer found for this merchant.";
  if (offer.kind === "shipping") return "Shipping savings depend on your order.";
  if (offer.minSpend > 0 && price < offer.minSpend) {
    return `Applies to orders of ${money(offer.minSpend)} or more.`;
  }
  return "";
}

export type BagTotals = {
  count: number;
  subtotal: number;
  /** Savings that could be estimated. */
  savings: number;
  /** Items whose offer could not be turned into a dollar figure. */
  unestimated: number;
  afterSavings: number;
};

/**
 * Totals for the bag. An offer applies once per merchant order, so items are
 * grouped by merchant: a percentage comes off that merchant's subtotal, and a
 * dollar amount comes off once if the subtotal reaches the minimum spend.
 */
export function bagTotals(items: Product[]): BagTotals {
  const byMerchant = new Map<string, Product[]>();
  for (const item of items) {
    byMerchant.set(item.merchantId, [...(byMerchant.get(item.merchantId) ?? []), item]);
  }

  let savings = 0;
  let unestimated = 0;
  for (const group of byMerchant.values()) {
    const offer = group[0].offer;
    if (!offer) continue;
    const merchantSubtotal = group.reduce((sum, item) => sum + item.price, 0);
    const saved = estimateSavings(merchantSubtotal, offer);
    if (saved === null) unestimated += group.length;
    else savings += saved;
  }

  const subtotal = items.reduce((sum, item) => sum + item.price, 0);
  return {
    count: items.length,
    subtotal: roundCents(subtotal),
    savings: roundCents(savings),
    unestimated,
    afterSavings: roundCents(subtotal - savings),
  };
}

/** "Up to 20% off", "$40 off $250+", "Free shipping". */
export function offerHeadline(offer: Offer) {
  if (offer.kind === "percent") return `${offer.value}% off`;
  if (offer.kind === "amount") {
    return offer.minSpend > 0
      ? `${money(offer.value)} off ${money(offer.minSpend)}+`
      : `${money(offer.value)} off`;
  }
  return "Free shipping";
}

/** "2h ago", "3d ago". */
export function checkedAgo(checkedAt: string, now = Date.now()) {
  const hours = Math.max(0, (now - new Date(checkedAt).getTime()) / 3_600_000);
  if (hours < 1) return "just now";
  if (hours < 48) return `${Math.round(hours)}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

export type StorefrontSignal = {
  /** lit: emphasised. warm: open as usual. quiet: dimmed. */
  level: "lit" | "warm" | "quiet";
  relevance: number;
  /** The strongest offer line for this storefront, or "". */
  offerLine: string;
  verified: boolean;
  offers: number;
};

/**
 * How each storefront should look, from how relevant it is to the shopper
 * and what offers were found there. This is where commerce data shapes the
 * world: a verified offer lifts a storefront, and a relevant storefront with
 * one is the first to light up.
 */
export function storefrontSignals(
  products: Product[],
  relevance: Record<CategoryId, number> | null,
  budget: number | null,
): Record<CategoryId, StorefrontSignal> {
  const categories: CategoryId[] = ["fashion", "beauty", "technology", "travel", "gifts"];
  const scored = categories.map((category) => {
    const inCategory = products.filter((product) => product.category === category);
    const affordable = inCategory.filter(
      (product) => budget === null || product.price <= budget,
    );
    const offers = new Map<string, { offer: Offer; saving: number }>();
    for (const product of affordable) {
      if (!product.offer) continue;
      const saving = estimateSavings(product.price, product.offer) ?? 0;
      const known = offers.get(product.offer.id);
      if (!known || saving > known.saving) {
        offers.set(product.offer.id, { offer: product.offer, saving });
      }
    }
    const ranked = [...offers.values()].sort(
      (a, b) =>
        Number(b.offer.verification.status === "verified") -
          Number(a.offer.verification.status === "verified") || b.saving - a.saving,
    );
    const best = ranked[0]?.offer ?? null;
    const verified = best?.verification.status === "verified";
    const base = relevance ? relevance[category] ?? 0 : 0.5;
    const score = base + (best ? (verified ? 0.2 : 0.08) : 0);
    return {
      category,
      score,
      signal: {
        level: "warm",
        relevance: base,
        offerLine: best
          ? `${best.kind === "percent" ? "Up to " : ""}${offerHeadline(best)}`
          : "",
        verified,
        offers: ranked.length,
      } as StorefrontSignal,
    };
  });

  if (relevance) {
    // Light at most three, and always the strongest one.
    const order = [...scored].sort((a, b) => b.score - a.score);
    order.forEach((entry, index) => {
      const lit =
        index === 0 || (index < 3 && entry.signal.relevance >= 0.5 && entry.score >= 0.6);
      entry.signal.level = lit ? "lit" : entry.signal.relevance >= 0.35 ? "warm" : "quiet";
    });
  }

  return Object.fromEntries(
    scored.map((entry) => [entry.category, entry.signal]),
  ) as Record<CategoryId, StorefrontSignal>;
}

export function money(value: number) {
  return value % 1 === 0
    ? `$${value.toLocaleString("en-US")}`
    : `$${value.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function roundCents(value: number) {
  return Math.round(value * 100) / 100;
}
