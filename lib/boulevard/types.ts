// Shared types for Midnight Holiday Boulevard. Everything here is plain JSON
// that crosses between the server routes and the browser.

export const CATEGORY_IDS = [
  "fashion",
  "beauty",
  "technology",
  "travel",
  "gifts",
] as const;

export type CategoryId = (typeof CATEGORY_IDS)[number];
export type SceneId = "boulevard" | CategoryId;

/** Where commerce data came from. "sample" is fictional placeholder data. */
export type CommerceSource = "sample" | "simplycodes";

export type Verification = {
  status: "verified" | "unverified";
  /** ISO time the offer was last checked. */
  checkedAt: string;
  /** 0 to 100: how often the code worked recently, when known. */
  successRate: number | null;
};

/**
 * An offer as the browser sees it. The promo code itself is never included:
 * it is fetched from /api/commerce/reveal when the shopper asks for it.
 */
export type Offer = {
  id: string;
  merchantId: string;
  title: string;
  /** percent: value is a percentage. amount: value is dollars off. */
  kind: "percent" | "amount" | "shipping";
  value: number;
  /** The order value the offer needs, or 0 for none. */
  minSpend: number;
  verification: Verification;
};

export type Product = {
  id: string;
  category: CategoryId;
  merchantId: string;
  merchant: string;
  name: string;
  price: number;
  blurb: string;
  tags: string[];
  /** A URL the browser can load. */
  image: string;
  /** The best current offer for this product's merchant, if any. */
  offer: Offer | null;
};

export type RevealedOffer = {
  code: string;
  /** Where to use it, when the source gives one. */
  url: string | null;
};

export type SnowLevel = "light" | "steady" | "heavy";

/** How the companion fox feels about a turn. */
export const COMPANION_MOODS = ["happy", "excited", "curious", "celebrate"] as const;
export type CompanionMood = (typeof COMPANION_MOODS)[number];

export type Branch = {
  scene: CategoryId;
  /** One line inviting the shopper there. */
  line: string;
};

/** What /api/concierge returns for an intent or a typed direction. */
export type ConciergeTurn = {
  /** One line the concierge says, shown over the scene. */
  narration: string;
  recipient: string;
  /** Dollars, or null when the shopper gave no budget. */
  budget: number | null;
  interests: string[];
  /** 0 to 1 for each storefront, or null when this turn leaves it as it was. */
  relevance: Record<CategoryId, number> | null;
  /** Product ids from the catalogue, best first. */
  picks: string[];
  /** A scene to move to now, or null. */
  goto: SceneId | null;
  /** A product to reveal now, or null. */
  reveal: string | null;
  /** An Orbis steering sentence for a weather or light change, or "". */
  atmosphere: string;
  /** A snow level to switch to, or null to leave it. */
  snow: SnowLevel | null;
  /** How the companion fox reacts to this turn, or null for no reaction. */
  mood: CompanionMood | null;
  /** A related discovery in another storefront, or null. */
  branch: Branch | null;
  /** Which path produced this turn. */
  engine: "claude" | "gemini" | "keywords";
};
