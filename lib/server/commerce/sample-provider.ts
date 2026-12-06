import type { Offer, Product, CategoryId } from "@/lib/boulevard/types";
import type { CommerceProvider } from "@/lib/server/commerce/provider";

import sample from "./sample-catalog.json";

// Fictional merchants, products and offers for building the experience
// before the SimplyCodes MCP is connected. The UI labels all of it as sample
// data, and every code begins with "SAMPLE-" so none can pass for a real one.

type SampleOffer = (typeof sample.offers)[number];

const HOUR_MS = 3_600_000;

function publicOffer(offer: SampleOffer): Offer {
  return {
    id: offer.id,
    merchantId: offer.merchantId,
    title: offer.title,
    kind: offer.kind as Offer["kind"],
    value: offer.value,
    minSpend: offer.minSpend,
    verification: {
      status: offer.verified ? "verified" : "unverified",
      // Relative to now, so the sample always reads as recently checked.
      checkedAt: new Date(Date.now() - offer.checkedHoursAgo * HOUR_MS).toISOString(),
      successRate: offer.successRate,
    },
  };
}

export const sampleProvider: CommerceProvider = {
  source: "sample",

  async catalogue() {
    const merchants = new Map(sample.merchants.map((merchant) => [merchant.id, merchant.name]));
    const offers = new Map(sample.offers.map((offer) => [offer.merchantId, publicOffer(offer)]));
    const products: Product[] = sample.products.map((product) => ({
      id: product.id,
      category: product.category as CategoryId,
      merchantId: product.merchantId,
      merchant: merchants.get(product.merchantId) ?? product.merchantId,
      name: product.name,
      price: product.price,
      blurb: product.blurb,
      tags: product.tags,
      image: `/products/${product.id}.jpg`,
      offer: offers.get(product.merchantId) ?? null,
    }));
    return { source: "sample", products };
  },

  async revealOffer(offerId) {
    const offer = sample.offers.find((entry) => entry.id === offerId);
    return offer ? { code: offer.code, url: null } : null;
  },
};
