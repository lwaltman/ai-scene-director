import type { Merchant, MerchantIntel, Offer } from "@/lib/relic/commerce-types";

import type { NeonCommerce } from "./provider";

// Simulated commerce data for building and rehearsing the game without a
// SimplyCodes key. Every merchant here is fictional and every code starts
// with SAMPLE-, so none of it can be mistaken for a live result; the game
// also shows a "Simulated data" label whenever this provider is in use.
// It includes a merchant with no offers and unverified offers on purpose,
// so those paths can be played.

type DemoOffer = Partial<Offer> & { title: string; code: string; verifiedHoursAgo?: number };
type DemoMerchant = Merchant & { offers: DemoOffer[] };

const MERCHANTS: DemoMerchant[] = [
  {
    id: "halcyon-audio",
    name: "Halcyon Audio",
    domain: null,
    category: "technology",
    tags: ["headphones", "earbuds", "audio", "music", "speakers", "sound"],
    offers: [
      { title: "20% off headphones and earbuds", code: "SAMPLE-HALCYON20", percentOff: 20, storewide: false, verified: true, successRate: 0.94, verifiedHoursAgo: 2 },
      { title: "$15 off orders over $120", code: "SAMPLE-HALCYON15", amountOff: 15, minimumSpend: 120, storewide: true, verified: true, successRate: 0.81, verifiedHoursAgo: 26 },
    ],
  },
  {
    id: "kestrel-optics",
    name: "Kestrel Optics",
    domain: null,
    category: "technology",
    tags: ["camera", "cameras", "photography", "lenses", "photo", "drone"],
    offers: [
      { title: "$60 off orders over $400", code: "SAMPLE-KESTREL60", amountOff: 60, minimumSpend: 400, storewide: true, verified: true, successRate: 0.88, verifiedHoursAgo: 5 },
    ],
  },
  {
    id: "pixelforge",
    name: "Pixelforge",
    domain: null,
    category: "technology",
    tags: ["gaming", "games", "console", "keyboard", "mouse", "monitor", "headset", "setup"],
    offers: [
      { title: "10% off gaming accessories", code: "SAMPLE-FORGE10", percentOff: 10, storewide: false, verified: false },
    ],
  },
  {
    id: "ohm-ampere",
    name: "Ohm & Ampere",
    domain: null,
    category: "technology",
    tags: ["computers", "laptops", "tablets", "electronics", "tech", "gadgets", "headphones"],
    offers: [],
  },
  {
    id: "maison-lumen",
    name: "Maison Lumen",
    domain: null,
    category: "fashion",
    tags: ["fashion", "clothing", "dresses", "coats", "luxury", "accessories", "gifts"],
    offers: [
      { title: "15% off sitewide", code: "SAMPLE-LUMEN15", percentOff: 15, storewide: true, verified: true, successRate: 0.9, verifiedHoursAgo: 3 },
    ],
  },
  {
    id: "thread-theory",
    name: "Thread Theory",
    domain: null,
    category: "fashion",
    tags: ["fashion", "shoes", "sneakers", "footwear", "streetwear", "bags"],
    offers: [
      { title: "$25 off orders over $150", code: "SAMPLE-THREAD25", amountOff: 25, minimumSpend: 150, storewide: true, verified: true, successRate: 0.77, verifiedHoursAgo: 30 },
      { title: "Free express shipping", code: "SAMPLE-THREADSHIP", storewide: true },
    ],
  },
  {
    id: "verdant-skin",
    name: "Verdant Skin",
    domain: null,
    category: "beauty",
    tags: ["beauty", "skincare", "fragrance", "perfume", "makeup", "self-care", "gifts"],
    offers: [
      { title: "25% off gift sets", code: "SAMPLE-VERDANT25", percentOff: 25, storewide: false, verified: true, successRate: 0.92, verifiedHoursAgo: 1 },
    ],
  },
  {
    id: "northbound-supply",
    name: "Northbound Supply",
    domain: null,
    category: "outdoor",
    tags: ["travel", "luggage", "outdoor", "hiking", "camping", "ski", "sports", "adventure"],
    offers: [
      { title: "20% off winter gear", code: "SAMPLE-NORTH20", percentOff: 20, storewide: false, verified: true, successRate: 0.85, verifiedHoursAgo: 8 },
    ],
  },
  {
    id: "hearth-orbit",
    name: "Hearth & Orbit",
    domain: null,
    category: "home",
    tags: ["home", "furniture", "decor", "kitchen", "candles", "lifestyle", "gifts", "cozy"],
    offers: [
      { title: "10% off your first order", code: "SAMPLE-HEARTH10", percentOff: 10, storewide: true },
    ],
  },
];

// Long enough to feel like a request in flight, and different per merchant
// so signals arrive one after another.
const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export const demoCommerce: NeonCommerce = {
  mode: "demo",
  merchants: () =>
    MERCHANTS.map(({ id, name, domain, category, tags }) => ({ id, name, domain, category, tags })),
  async offers(merchant) {
    const found = MERCHANTS.find((item) => item.id === merchant.id);
    await delay(500 + (merchant.id.length % 5) * 260);
    const now = Date.now();
    return {
      merchant,
      offers: (found?.offers ?? []).map((offer, index) => ({
        ref: `${merchant.id}-${index + 1}`,
        title: offer.title,
        percentOff: offer.percentOff ?? null,
        amountOff: offer.amountOff ?? null,
        minimumSpend: offer.minimumSpend ?? null,
        storewide: offer.storewide ?? null,
        verified: offer.verified ?? null,
        successRate: offer.successRate ?? null,
        lastVerifiedAt:
          offer.verifiedHoursAgo !== undefined
            ? new Date(now - offer.verifiedHoursAgo * 3_600_000).toISOString()
            : null,
        endsOn: null,
        code: offer.code,
        revealUrl: null,
        storeUrl: null,
      })),
      fetchedAt: new Date(now).toISOString(),
      ttlSeconds: null,
      source: "demo",
    } satisfies MerchantIntel;
  },
};
