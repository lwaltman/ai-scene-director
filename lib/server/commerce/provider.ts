// The seam between the Boulevard and its commerce data.
//
// Everything the app knows about merchants, products, prices and offers comes
// through a CommerceProvider, on the server. Phase 1 ships the sample
// provider. The SimplyCodes MCP adapter (offers, promo opportunities and
// verification from mcp.axioms.ai) and a real product source implement the
// same interface, so nothing in the UI changes when they arrive.
//
// Rules every provider must keep:
// - Never return an offer, code, price or merchant that the source did not
//   give. The UI shows "No current offer found" when there is none.
// - Promo codes leave the server only through revealOffer.
// - Credentials stay in server-side environment variables.

import type {
  CommerceSource,
  Product,
  RevealedOffer,
} from "@/lib/boulevard/types";

export type Catalogue = {
  source: CommerceSource;
  /** Products with their merchant's best current offer attached. */
  products: Product[];
};

export interface CommerceProvider {
  readonly source: CommerceSource;
  /** Everything on the boulevard tonight. */
  catalogue(): Promise<Catalogue>;
  /** The code for one offer, or null if the source no longer has it. */
  revealOffer(offerId: string): Promise<RevealedOffer | null>;
}
