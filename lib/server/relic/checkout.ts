import type { CheckoutHandoff, Merchant } from "@/lib/relic/commerce-types";

import { AXIOMS_DEALS, axiomsKey, callAxioms, refusalIn } from "./axioms";

// The last step of the purchase: axioms_resolve_checkout on the SimplyCodes
// server. Given a merchant's exact storefront domain it returns SimplyCodes'
// verified answer and a checkout link, which is relayed unchanged. Its
// `price` is always null ("no_live_price_source"), so no price is shown.
//
// It carries SimplyCodes' get_merchant_codes answer, so treat it as a lookup
// that counts toward the daily promo cap: it is only made when the shopper
// asks to check out, and the answer is kept for a few minutes.

const TIMEOUT_MS = 12_000;
const TTL_MS = 10 * 60_000;
const cache = new Map<string, { handoff: CheckoutHandoff; until: number }>();

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

const REFUSALS: Record<string, string> = {
  rate_capped: "Today's SimplyCodes lookup cap has been reached.",
  rate_limited: "SimplyCodes asked us to slow down. Try again in a moment.",
  access_pending: "SimplyCodes has not approved developer access for this key yet.",
  access_denied: "SimplyCodes declined access for this key.",
  merchant_not_found: "SimplyCodes does not know this merchant by that domain.",
  keyed_only: "SimplyCodes needs a key for this.",
};

export async function resolveCheckout(merchant: Merchant): Promise<CheckoutHandoff> {
  // Only a real storefront domain is sent: a guessed one answers merchant_not_found.
  if (!merchant.domain) return { status: "failed", reason: "This merchant is simulated, so there is no checkout to hand off to." };
  if (!axiomsKey()) return { status: "failed", reason: "Set AXIOMS_API_KEY in .env.local to resolve a checkout." };
  const cached = cache.get(merchant.domain);
  if (cached && cached.until > Date.now()) return cached.handoff;
  try {
    const { answer, isError } = await callAxioms(AXIOMS_DEALS, "axioms_resolve_checkout", { merchant: merchant.domain, limit: 3 }, TIMEOUT_MS);
    const status = text(answer.status);
    const refusal = refusalIn(answer);
    const link = text(answer.checkout_link);
    if (isError || status !== "ok" || !link) {
      const known = Object.keys(REFUSALS).find((name) => refusal.includes(name) || JSON.stringify(answer).includes(name));
      return {
        status: status === "unresolved" ? "unresolved" : status === "refused" || known ? "refused" : "failed",
        reason: known ? REFUSALS[known] : text(answer.reason) ?? "SimplyCodes could not resolve a checkout for this merchant.",
      };
    }
    const simplycodes = (answer.simplycodes ?? {}) as Record<string, unknown>;
    const kind = answer.checkout_link_kind;
    const handoff: CheckoutHandoff = {
      status: "ok",
      link,
      kind: kind === "reveal_code" || kind === "store_page" ? kind : null,
      capsule: text(simplycodes.capsule),
      offers: Array.isArray(simplycodes.offers) ? simplycodes.offers.length : 0,
      resolvedAt: new Date().toISOString(),
    };
    cache.set(merchant.domain, { handoff, until: Date.now() + TTL_MS });
    return handoff;
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : String(caught);
    console.error("axioms_resolve_checkout:", message);
    return {
      status: "failed",
      reason: /timed? ?out|timeout|abort/i.test(message)
        ? "SimplyCodes took too long to answer."
        : /\b401\b|\b403\b|invalid_token|insufficient_scope|unauthor/i.test(message)
          ? "Axioms rejected the key in AXIOMS_API_KEY."
          : "SimplyCodes could not be reached.",
    };
  }
}
