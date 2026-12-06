import type { ClaimCheck, GradedClaim } from "@/lib/relic/commerce-types";

import { AXIOMS_TRUTH, axiomsKey, callAxioms, refusalIn } from "./axioms";

// axioms_check: is something the shopper was told actually true? A label, an
// ad, a review, a line from a video. A claim graded before answers at once;
// otherwise a job starts and answers "pending" with a check_id, which is
// polled every few seconds (grading usually takes 15 to 25 seconds). Pending
// is never a grade and is never shown as one.
//
// Whatever the graph says is passed on in its own words: the state, the
// plain truth, the condition it holds under, and what it rests on. Nothing
// is added, and a claim it cannot grade is shown as not graded.
//
// On event and Explorer access Axioms may keep the text for up to 30 days,
// so the page asks the shopper to leave personal details out.

const TIMEOUT_MS = 15_000;
const STATES = ["verified", "failed_check", "not_checkable", "checked_not_settled", "not_covered"] as const;
const REASONS: Record<string, string> = {
  not_covered: "The Axioms truth graph does not cover this claim yet.",
  check_failed: "Axioms could not finish grading this claim.",
  budget_deferred: "Axioms has put this check off for now: its grading budget is used up.",
  refused: "Axioms declined to grade this.",
};

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : null);

function toClaim(raw: Record<string, unknown>): GradedClaim | null {
  const state = STATES.find((name) => name === raw.state);
  const said = text(raw.text);
  if (!state || !said) return null;
  const receipts = Array.isArray(raw.receipts) ? (raw.receipts as Record<string, unknown>[]) : [];
  return {
    text: said,
    state,
    plainTruth: text(raw.plain_truth),
    condition: text(raw.condition) ?? text(raw.qualifier),
    whatWouldChange: text(raw.what_would_change),
    reason: text(raw.reason),
    receipts: receipts
      .map((receipt) => ({
        domain: text(receipt.domain) ?? text(receipt.host),
        url: text(receipt.url),
        quote: text(receipt.quote),
      }))
      .filter((receipt) => receipt.domain || receipt.url || receipt.quote)
      .slice(0, 3),
  };
}

/** Start a check with `claim`, or ask how one is going with `checkId`. */
export async function checkClaim(input: { claim: string; category?: string } | { checkId: string }): Promise<ClaimCheck> {
  if (!axiomsKey()) {
    return { status: "not_configured", reason: "Set AXIOMS_API_KEY in .env.local to check a claim against the Axioms truth graph." };
  }
  const args =
    "checkId" in input
      ? { check_id: input.checkId }
      : { claim: input.claim, ...(input.category ? { category: input.category } : {}) };
  try {
    const { answer, isError } = await callAxioms(AXIOMS_TRUTH, "axioms_check", args, TIMEOUT_MS);
    const status = text(answer.status);
    if (refusalIn(answer) === "rate_capped" || JSON.stringify(answer).includes("rate_capped")) {
      return { status: "rate_capped", reason: "Axioms' daily limit is reached. Try again tomorrow." };
    }
    if (status === "pending" && text(answer.check_id)) {
      const wait = typeof answer.retry_after_ms === "number" ? answer.retry_after_ms : 3_000;
      return { status: "pending", checkId: text(answer.check_id)!, retryAfterMs: Math.max(3_000, wait) };
    }
    if (status === "graded") {
      const claims = (Array.isArray(answer.claims) ? (answer.claims as Record<string, unknown>[]) : [])
        .map(toClaim)
        .filter((claim): claim is GradedClaim => claim !== null);
      if (claims.length) {
        return {
          status: "graded",
          claims,
          source: answer.source === "cache" || answer.source === "fresh" ? answer.source : null,
          gradedAt: text(answer.graded_at),
        };
      }
      return { status: "check_failed", reason: "Axioms answered, but with no grade for this claim." };
    }
    if (status === "not_covered" || status === "check_failed" || status === "budget_deferred" || status === "refused") {
      return { status, reason: text(answer.reason) ?? text(answer.note) ?? REASONS[status] };
    }
    return { status: "unavailable", reason: isError ? refusalIn(answer) || "Axioms could not answer." : "Axioms could not answer." };
  } catch (caught) {
    const message = caught instanceof Error ? caught.message : String(caught);
    console.error("axioms_check:", message);
    const denied = /\b401\b|\b403\b|invalid_token|insufficient_scope|unauthor/i.test(message);
    return {
      status: denied ? "not_configured" : "unavailable",
      reason: denied ? "Axioms rejected the key in AXIOMS_API_KEY." : "The Axioms truth graph could not be reached.",
    };
  }
}
