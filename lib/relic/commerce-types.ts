// Commerce types. Nothing here is specific to where the data comes from:
// the game sees merchants, offers and typed failures, and the server decides
// whether those are simulated or live.

export const CATEGORY_IDS = ["technology", "fashion", "beauty", "outdoor", "home"] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

/** "demo" is simulated data and is always labelled as such. */
export type CommerceMode = "demo" | "simplycodes";

export type Merchant = {
  id: string;
  name: string;
  /** The merchant's web domain, or null for a simulated merchant. */
  domain: string | null;
  category: CategoryId;
  /** What it sells, in a few words, for matching a request to it. */
  tags: string[];
};

/** One promotion, as the commerce source states it. Null means "not stated". */
export type Offer = {
  ref: string;
  title: string;
  percentOff: number | null;
  /** Dollars. */
  amountOff: number | null;
  /** Dollars. */
  minimumSpend: number | null;
  storewide: boolean | null;
  verified: boolean | null;
  /** 0 to 1: the share of recent attempts that worked. */
  successRate: number | null;
  lastVerifiedAt: string | null;
  endsOn: string | null;
  /** The code itself, when the source supplies it. */
  code: string | null;
  /** Links from the source, passed on unchanged. */
  revealUrl: string | null;
  storeUrl: string | null;
};

/** What SimplyCodes says about a merchant's codes as a whole, from its checkout tests. */
export type MerchantVerification = {
  /** VERIFIED_OK, CONFIDENT_NO, UNTESTED or WITHHELD, as served. */
  verdict: string | null;
  testedCount: number | null;
  workingCount: number | null;
  /** 0 to 1: the share of tested codes that work. Not the merchant's redemption rate. */
  workingRate: number | null;
  lastVerifiedAt: string | null;
  /** The sentence SimplyCodes supplies for citing, passed on unchanged. */
  capsule: string | null;
  methodologyUrl: string | null;
};

export type MerchantIntel = {
  merchant: Merchant;
  /** Present when the source is SimplyCodes. */
  verification?: MerchantVerification;
  /** Why there are no offers although the merchant was read, when the source says. */
  note?: string;
  /** In the order the source served them. */
  offers: Offer[];
  fetchedAt: string;
  /** How long the source says this answer stays good, or null. */
  ttlSeconds: number | null;
  source: CommerceMode;
};

export type CommerceFailure = {
  kind:
    | "not_configured"
    | "access_pending"
    | "rate_limited"
    | "rate_capped"
    | "merchant_not_found"
    | "timeout"
    | "unavailable";
  message: string;
  /** Seconds to wait, for rate_limited. */
  retryAfter?: number;
  /** Where to apply for access, for access_pending. */
  applyUrl?: string;
};

/** One claim, as axioms_check graded it. Every field is the graph's own. */
export type GradedClaim = {
  text: string;
  state: "verified" | "failed_check" | "not_checkable" | "checked_not_settled" | "not_covered";
  plainTruth: string | null;
  condition: string | null;
  whatWouldChange: string | null;
  reason: string | null;
  /** Where the grade rests, when the graph says. */
  receipts: { domain: string | null; url: string | null; quote: string | null }[];
};

/** What axioms_check answered about something the shopper was told. */
export type ClaimCheck =
  | { status: "graded"; claims: GradedClaim[]; source: "cache" | "fresh" | null; gradedAt: string | null }
  /** Still being graded: ask again with the id. Never a grade. */
  | { status: "pending"; checkId: string; retryAfterMs: number }
  | {
      status: "not_covered" | "check_failed" | "budget_deferred" | "refused" | "rate_capped" | "not_configured" | "unavailable";
      reason: string;
    };

/**
 * The handoff to checkout for one merchant, from axioms_resolve_checkout.
 * The link is SimplyCodes' own and is passed on unchanged. There is never a
 * price: the tool says itself that it has no live price source.
 */
export type CheckoutHandoff =
  | {
      status: "ok";
      link: string;
      /** Which SimplyCodes page the link is, as served. */
      kind: "reveal_code" | "store_page" | null;
      /** The sentence SimplyCodes supplies for citing, passed on unchanged. */
      capsule: string | null;
      /** How many offers SimplyCodes returned with it. */
      offers: number;
      resolvedAt: string;
    }
  | { status: "unresolved" | "refused" | "failed"; reason: string };

export type ScanResponse = { intel: MerchantIntel } | { failure: CommerceFailure };

export type MissionMerchant = Merchant & {
  /** 0 to 1: how well this merchant fits the request, from the Game Master. */
  relevance: number;
};

export type SignalStatus = "scanning" | "detected" | "empty" | "failed";

/** A merchant's transmission, as the scanner found it. */
export type Signal = {
  id: string;
  merchant: MissionMerchant;
  status: SignalStatus;
  intel: MerchantIntel | null;
  failure: CommerceFailure | null;
  /** 0 to 100. See lib/neon/signals.ts for what goes into it. */
  strength: number;
  decoded: boolean;
  /** True when the decoder was solved, not skipped. */
  solved: boolean;
};


// ---------------------------------------------------------------------------
// The Axioms truth graph: what actually matters when choosing in a category.
// These are category rules, never prices or offers.
// ---------------------------------------------------------------------------

export type TruthLaw = {
  id: string;
  text: string;
  /** "forged" rules are verified; "probable" ones are not yet. */
  tier: "forged" | "probable";
};

export type TruthPack =
  | {
      status: "ok";
      /** The category Axioms resolved the topic to. */
      category: string;
      laws: TruthLaw[];
      generatedAt: string;
      /** "forged_verified" or "baseline_unverified", as served. */
      verification: string | null;
      /** What was asked. */
      topic: string;
      /** The narrowing question sent with it, if any. */
      question?: string;
      /** The words of the question the graph had rules for, and those it had none for. */
      matched?: string[];
      unaddressed?: string[];
      /** The shopper's choices that narrowed it, in the order they were made. Set by the page. */
      narrowedBy?: string[];
    }
  | {
      /** not_covered and refused are Axioms' own answers; the others are ours. */
      status: "not_covered" | "refused" | "rate_capped" | "not_configured" | "unavailable";
      reason: string;
      topic: string;
    }
  | {
      /**
       * Axioms had no category of that name and answered with its nearest
       * guess. The rules are for something else, so they are not shown.
       */
      status: "guessed";
      /** The category it guessed. */
      nearest: string;
      reason: string;
      topic: string;
    };
