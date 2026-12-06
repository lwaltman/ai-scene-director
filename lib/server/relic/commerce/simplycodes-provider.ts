import type { Merchant, MerchantIntel, MerchantVerification, Offer } from "@/lib/relic/commerce-types";

import { AXIOMS_DEALS, axiomsKey, callAxioms, refusalIn } from "../axioms";
import { LIVE_MERCHANTS } from "./merchants";
import { CommerceError, type NeonCommerce } from "./provider";

// The SimplyCodes MCP ("SimplyCodes Verified Deals") at
// https://mcp.axioms.ai/mcp/deals, written from https://developers.axioms.ai/
// (llms-full.txt and tools.json) as read on 6 Dec 2026:
//
// - get_merchant_verification(merchant) says how a merchant's codes are
//   doing as a whole: how many SimplyCodes tested at checkout, how many
//   work, when the last test ran, and a sentence to cite. It does not count
//   toward the daily promo cap, so every merchant is scanned with it first.
// - get_merchant_codes(merchant, limit) returns the offers, in SimplyCodes'
//   own order. It does count, so it is only asked when the scan does not say
//   there is nothing working.
// - Event and Explorer keys are reveal-only: an offer carries a reveal_url
//   to its SimplyCodes page and no code string.
// - amount_off is in cents. minimum_spend_cents is in cents.
// - Their rules: cite SimplyCodes with the date, pass reveal_url and
//   store_url on unchanged, keep the serving order, one merchant per lookup,
//   the exact storefront domain (a wrong one answers merchant_not_found).
//
// THIS FILE HAS NOT BEEN RUN AGAINST THE LIVE SERVICE: there was no key when
// it was written. The docs give no example answers, so check the first real
// one against toOffer() and toVerification() with scripts/check-axioms.mjs.

const TIMEOUT_MS = 12_000;
const OFFERS_PER_MERCHANT = 5;
const DEFAULT_TTL_SECONDS = 600;

const cache = new Map<string, { intel: MerchantIntel; until: number }>();

type Raw = Record<string, unknown>;
const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);
const number = (value: unknown) => (typeof value === "number" && Number.isFinite(value) ? value : null);
const flag = (value: unknown) => (typeof value === "boolean" ? value : null);
/** A rate, whether it was served as 0 to 1 or as a percentage. */
const share = (value: unknown) => {
  const rate = number(value);
  return rate === null ? null : rate > 1 ? rate / 100 : rate;
};

function toOffer(raw: Raw, index: number, storeUrl: string | null): Offer {
  const minimum = number(raw.minimum_spend_cents);
  const amount = number(raw.amount_off);
  return {
    ref: text(raw.code_ref) ?? `offer-${index + 1}`,
    title: text(raw.title) ?? "Offer",
    percentOff: number(raw.percent_off) || null,
    // Served in cents: 2000 is $20.
    amountOff: amount ? amount / 100 : null,
    minimumSpend: minimum ? minimum / 100 : null,
    storewide: flag(raw.storewide),
    verified: flag(raw.verified),
    successRate: share(raw.success_rate),
    lastVerifiedAt: text(raw.last_verified_at),
    endsOn: text(raw.ends_on),
    // Paid tiers only. On an event key there is a reveal_url instead.
    code: text(raw.code),
    revealUrl: text(raw.reveal_url),
    storeUrl: text(raw.store_url) ?? storeUrl,
  };
}

function toVerification(answer: Raw): MerchantVerification {
  const meta = (answer.meta ?? {}) as Raw;
  return {
    verdict: text(answer.verdict),
    testedCount: number(answer.tested_count),
    workingCount: number(answer.working_count),
    workingRate: share(answer.working_rate),
    lastVerifiedAt: text(answer.last_verified_at) ?? text(meta.verified_at),
    capsule: text(answer.capsule),
    methodologyUrl: text(meta.methodology_url),
  };
}

/** A documented refusal in an answer, as a failure the game can show. */
function failureIn(answer: Raw, isError: boolean) {
  const name = refusalIn(answer);
  const haystack = `${name} ${isError ? JSON.stringify(answer) : ""}`;
  if (/access_pending|developer_access_required/.test(haystack)) {
    return new CommerceError({
      kind: "access_pending",
      message: "SimplyCodes has not approved developer access for this key yet.",
      applyUrl: text(answer.apply_url) ?? undefined,
    });
  }
  if (/merchant_not_found/.test(haystack)) {
    return new CommerceError({ kind: "merchant_not_found", message: "SimplyCodes does not know this merchant by that domain." });
  }
  if (/rate_capped/.test(haystack)) {
    return new CommerceError({ kind: "rate_capped", message: "Today's SimplyCodes lookup cap has been reached." });
  }
  if (/rate_limited/.test(haystack)) {
    return new CommerceError({
      kind: "rate_limited",
      message: "SimplyCodes asked us to slow down.",
      retryAfter: number(answer.retry_after) ?? undefined,
    });
  }
  if (isError) {
    return new CommerceError({
      kind: "unavailable",
      message: text(answer.message) ?? (name || "SimplyCodes could not answer."),
    });
  }
  return null;
}

async function ask(tool: string, args: Raw): Promise<Raw> {
  try {
    const { answer, isError } = await callAxioms(AXIOMS_DEALS, tool, args, TIMEOUT_MS);
    const failure = failureIn(answer, isError);
    if (failure) throw failure;
    return answer;
  } catch (caught) {
    if (caught instanceof CommerceError) throw caught;
    const message = caught instanceof Error ? caught.message : String(caught);
    console.error(`SimplyCodes ${tool}:`, message);
    if (/timed? ?out|timeout|abort/i.test(message)) {
      throw new CommerceError({ kind: "timeout", message: "SimplyCodes took too long to answer." });
    }
    if (/\b401\b|\b403\b|unauthor|missing_token|invalid_token/i.test(message)) {
      throw new CommerceError({ kind: "not_configured", message: "SimplyCodes rejected the key in AXIOMS_API_KEY." });
    }
    if (/\b429\b/.test(message)) {
      throw new CommerceError({ kind: "rate_limited", message: "SimplyCodes asked us to slow down." });
    }
    throw new CommerceError({ kind: "unavailable", message: "SimplyCodes could not be reached." });
  }
}

async function lookUp(merchant: Merchant): Promise<MerchantIntel> {
  const name = merchant.domain ?? merchant.name;
  // The scan: free of the promo cap, and enough to know whether to ask for codes.
  const scan = await ask("get_merchant_verification", { merchant: name });
  const verification = toVerification(scan);
  const scanMeta = (scan.meta ?? {}) as Raw;
  const intel: MerchantIntel = {
    merchant,
    offers: [],
    fetchedAt: text(scanMeta.generated_at) ?? new Date().toISOString(),
    ttlSeconds: number(scanMeta.ttl_seconds),
    source: "simplycodes",
    verification,
  };
  if (verification.workingCount === 0) {
    intel.note = "SimplyCodes lists no working code for this merchant right now.";
    return intel;
  }
  try {
    const answer = await ask("get_merchant_codes", { merchant: name, limit: OFFERS_PER_MERCHANT });
    const offers = Array.isArray(answer.offers) ? (answer.offers as Raw[]) : [];
    const meta = (answer.meta ?? {}) as Raw;
    intel.offers = offers.map((raw, index) => toOffer(raw, index, text(answer.store_url)));
    intel.fetchedAt = text(meta.generated_at) ?? intel.fetchedAt;
    intel.ttlSeconds = number(meta.ttl_seconds) ?? intel.ttlSeconds;
    verification.capsule = text(answer.capsule) ?? verification.capsule;
  } catch (caught) {
    // The scan still stands. Say why there are no offers with it.
    if (!(caught instanceof CommerceError)) throw caught;
    if (caught.failure.kind !== "rate_capped" && caught.failure.kind !== "rate_limited") throw caught;
    intel.note = `${caught.failure.message} The merchant's verification record is shown without its offers.`;
  }
  return intel;
}

export const simplyCodesCommerce: NeonCommerce = {
  mode: "simplycodes",
  merchants: () => LIVE_MERCHANTS,
  async offers(merchant) {
    if (!axiomsKey()) {
      throw new CommerceError({
        kind: "not_configured",
        message: "Set AXIOMS_API_KEY in .env.local to read live offers from SimplyCodes.",
      });
    }
    const cached = cache.get(merchant.id);
    if (cached && cached.until > Date.now()) return cached.intel;
    const intel = await lookUp(merchant);
    cache.set(merchant.id, {
      intel,
      until: Date.now() + (intel.ttlSeconds ?? DEFAULT_TTL_SECONDS) * 1_000,
    });
    return intel;
  },
};
