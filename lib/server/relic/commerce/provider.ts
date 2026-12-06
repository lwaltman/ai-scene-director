import type { CommerceFailure, CommerceMode, Merchant, MerchantIntel } from "@/lib/relic/commerce-types";

/**
 * Where Neon Protocol's commerce facts come from. The demo provider serves
 * simulated merchants; the SimplyCodes provider asks the SimplyCodes MCP.
 * The game is written against this interface only.
 */
export interface NeonCommerce {
  readonly mode: CommerceMode;
  /** The merchants a mission may draw on. The MCP cannot search, so this is a list. */
  merchants(): Merchant[];
  /** One merchant's current offers. Throws CommerceError when it cannot answer. */
  offers(merchant: Merchant): Promise<MerchantIntel>;
}

/** A failure the game can show and react to, never a made-up offer. */
export class CommerceError extends Error {
  constructor(readonly failure: CommerceFailure) {
    super(failure.message);
  }
}
