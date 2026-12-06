import type { TruthLaw, TruthPack } from "@/lib/relic/commerce-types";

import { AXIOMS_TRUTH, axiomsKey, callAxioms, refusalIn } from "./axioms";

// The Axioms truth graph, through axioms_consult: given what the player is
// shopping for, the category rules that actually matter when choosing. It is
// a rules layer, not a catalogue or a price feed, and nothing here is turned
// into a claim about an offer. Whatever Axioms answers is passed on as it
// is: a category it does not cover is shown as not covered.
//
// Leave personal details out of what is sent: on event and Explorer access
// Axioms may keep the topic and question for up to 30 days.

const TIMEOUT_MS = 12_000;
const TTL_MS = 30 * 60_000;
const cache = new Map<string, { pack: TruthPack; until: number }>();
const pending = new Map<string, Promise<TruthPack>>();

const text = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim() : "");

const words = (value: unknown) =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string" && !!item.trim()) : [];

function toPack(topic: string, question: string, answer: Record<string, unknown>, isError: boolean): TruthPack {
  const status = text(answer.status);
  const refusal = refusalIn(answer);
  if (refusal === "rate_capped") {
    return { status: "rate_capped", topic, reason: `Axioms' daily limit is reached${text(answer.resets_at) ? ` until ${text(answer.resets_at)}` : ""}.` };
  }
  if (status === "not_covered" || status === "refused") {
    // Axioms' reason is sometimes a code ("shelf_low_confidence"): that is said in words.
    const given = text(answer.reason);
    const coded = /^[a-z_]+$/.test(given);
    const plain =
      status === "refused"
        ? "Axioms declined this topic."
        : given === "shelf_low_confidence"
          ? "The Axioms truth graph has nothing close enough to this to answer with confidence, so no rules are shown."
          : "The Axioms truth graph does not cover this category yet.";
    return { status, topic, reason: given && !coded ? given : plain };
  }
  const pack = (answer.pack ?? null) as Record<string, unknown> | null;
  const laws: TruthLaw[] = (Array.isArray(pack?.laws) ? (pack.laws as Record<string, unknown>[]) : [])
    .map((law) => ({
      id: text(law.id),
      text: text(law.text),
      tier: law.tier === "forged" ? ("forged" as const) : ("probable" as const),
    }))
    .filter((law) => law.text);
  if (isError || status !== "ok" || !pack || !laws.length) {
    return { status: "unavailable", topic, reason: refusal || text(answer.message) || "Axioms could not answer." };
  }
  // How Axioms got from what was asked to a category. By its name (a slug,
  // a prefix of one, or a known other name for it) the rules are about what
  // was asked. By "retrieval" it is the nearest thing it has, which may be
  // something else entirely: those rules are only used when the words of
  // the request match the category's name closely, and otherwise they are
  // withheld and the page says so.
  const resolved = (answer.resolved ?? {}) as Record<string, unknown>;
  const match = (resolved.match ?? {}) as Record<string, unknown>;
  if (resolved.by === "retrieval" && !(typeof match.lex_grade === "number" && match.lex_grade >= 3)) {
    const nearest = (text(pack.category) || "another category").replace(/-/g, " ");
    return {
      status: "guessed",
      topic,
      nearest,
      reason: `The Axioms truth graph has no category for this. The nearest it has is ${nearest}, which is a guess, so those rules are not shown.`,
    };
  }
  const provenance = (answer.provenance ?? {}) as Record<string, unknown>;
  // Which words of the question it had rules for, and which it did not.
  const focus = (answer.consultation_focus ?? {}) as Record<string, unknown>;
  return {
    status: "ok",
    topic,
    ...(question ? { question, matched: words(focus.matched_terms), unaddressed: words(focus.unaddressed_terms) } : {}),
    category: text(pack.category) || topic,
    laws,
    generatedAt: text(pack.generated_at) || new Date().toISOString(),
    verification: text(provenance.verification_status) || null,
  };
}

/** What actually matters when choosing `topic`, narrowed by `question` when there is one. */
export async function consultTruth(topic: string, question = ""): Promise<TruthPack> {
  const about = topic.replace(/\s+/g, " ").trim().slice(0, 200);
  const asked = question.replace(/\s+/g, " ").trim().slice(0, 500);
  if (!about) return { status: "unavailable", topic: about, reason: "Nothing was asked." };
  if (!axiomsKey()) {
    return { status: "not_configured", topic: about, reason: "Set AXIOMS_API_KEY in .env.local to consult the Axioms truth graph." };
  }
  const key = `${about.toLowerCase()}|${asked.toLowerCase()}`;
  const cached = cache.get(key);
  if (cached && cached.until > Date.now()) return cached.pack;
  const running = pending.get(key);
  if (running) return running;
  const job = (async () => {
    try {
      const { answer, isError } = await callAxioms(
        AXIOMS_TRUTH,
        "axioms_consult",
        { topic: about, ...(asked ? { question: asked } : {}) },
        TIMEOUT_MS,
      );
      const pack = toPack(about, asked, answer, isError);
      // Honest noes are kept too, briefly, so a category is not asked about over and over.
      if (pack.status !== "unavailable") cache.set(key, { pack, until: Date.now() + (pack.status === "ok" || pack.status === "guessed" ? TTL_MS : 5 * 60_000) });
      return pack;
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : String(caught);
      console.error("Axioms truth graph:", message);
      const denied = /\b401\b|\b403\b|invalid_token|insufficient_scope|unauthor/i.test(message);
      return {
        status: denied ? ("not_configured" as const) : ("unavailable" as const),
        topic: about,
        reason: denied ? "Axioms rejected the key in AXIOMS_API_KEY." : "The Axioms truth graph could not be reached.",
      };
    } finally {
      pending.delete(key);
    }
  })();
  pending.set(key, job);
  return job;
}
