import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";

import type { AttuneResponse } from "@/lib/relic/taste";
import {
  CLOSING_INSTRUCTIONS,
  CLOSING_SCHEMA,
  INSTRUCTIONS,
  ROUND_SCHEMA,
  type RawRound,
  cleanPicks,
  finishClosing,
  finishRound,
  kindFor,
  scriptedClosing,
  scriptedRound,
  subjectLine,
  userMessageFor,
} from "@/lib/server/relic/attunement";
import { TRUTH_TOPICS, categoryOf, narrowing } from "@/lib/relic/taste";
import { neonCommerce } from "@/lib/server/relic/commerce";
import { consultTruth } from "@/lib/server/relic/truth";

// Treasure in the escape. Given the choices so far, returns the next three
// treasures, or the closing words once all the rounds are done. Claude writes
// them when ANTHROPIC_API_KEY is set; otherwise, or if Claude does not answer
// in time or writes something that cannot be used, the scripted ones are
// used, so the chase never waits. It reads no offers: only the list of merchants.
const CLAUDE_MODEL = "claude-opus-5-5";
// The chase goes on while this runs, so it cannot wait long.
const TIMEOUT_MS = 9_000;
const MAX_REQUEST_CHARS = 300;

export const runtime = "nodejs";

async function askClaude<T>(apiKey: string, system: string, schema: Record<string, unknown>, userMessage: string) {
  const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
  const stream = client.messages.stream({
    model: CLAUDE_MODEL,
    max_tokens: 900,
    output_config: { effort: "low", format: { type: "json_schema", schema } },
    system,
    messages: [{ role: "user", content: userMessage }],
  });
  const response = await stream.finalMessage();
  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") {
    throw new Error(`Claude stopped with ${response.stop_reason}`);
  }
  const text = response.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("");
  return JSON.parse(text) as T;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    picks?: unknown;
    request?: unknown;
    topic?: unknown;
    subject?: { name?: unknown; interests?: unknown } | null;
  } | null;
  // Who the request is for, when it is a gift: the treasures ask about them.
  const named = typeof body?.subject?.name === "string" ? body.subject.name.replace(/\s+/g, " ").trim().slice(0, 40) : "";
  const subject = named
    ? {
        name: named,
        interests: (Array.isArray(body?.subject?.interests) ? body.subject.interests : [])
          .filter((item): item is string => typeof item === "string")
          .map((item) => item.trim().slice(0, 30))
          .filter(Boolean)
          .slice(0, 5),
      }
    : null;
  // The mainline product the truth graph is asked about. The request itself
  // may name people and is not a product, so it is never sent to Axioms.
  const product = typeof body?.topic === "string" ? body.topic.replace(/\s+/g, " ").trim().slice(0, 120) : "";
  const picks = cleanPicks(body?.picks);
  const ask = typeof body?.request === "string" ? body.request.trim().slice(0, MAX_REQUEST_CHARS) : "";
  const commerce = neonCommerce();
  const merchants = commerce.merchants();
  const simulated = commerce.mode === "demo";
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  const headers = { "Cache-Control": "no-store, max-age=0" };
  const kind = kindFor(picks);

  // Every round has been answered: the closing words.
  if (!kind) {
    let done: ReturnType<typeof finishClosing> = scriptedClosing(picks);
    if (apiKey) {
      try {
        const chosen = picks
          .map((pick, index) => `${index + 1}. ${pick.kind}: chose "${pick.label}" (${pick.value}); passed over ${pick.passed.map((label) => `"${label}"`).join(" and ")}`)
          .join("\n");
        const raw = await askClaude<{ summary: string; line: string }>(
          apiKey,
          CLOSING_INSTRUCTIONS,
          CLOSING_SCHEMA,
          [chosen, ask ? `Their shopping request: ${ask}` : "They have not asked for anything to shop for.", subjectLine(subject)]
            .filter(Boolean)
            .join("\n\n"),
        );
        done = finishClosing(raw, picks);
      } catch (caught) {
        console.error("Escape treasure: Claude did not write the closing", caught);
      }
    }
    return NextResponse.json({ done } satisfies AttuneResponse, { headers });
  }

  if (apiKey) {
    try {
      // The round about what kind of thing they reach for is built on what
      // the Axioms truth graph says actually matters there, when it knows.
      let rules = "";
      if (kind === "style") {
        const category = categoryOf(picks.find((pick) => pick.kind === "category")?.value);
        const topic = product || (category ? TRUTH_TOPICS[category] : "");
        const truth = topic
          ? await Promise.race([
              consultTruth(topic, narrowing(picks).question),
              new Promise<null>((resolve) => setTimeout(() => resolve(null), 3_000)),
            ])
          : null;
        if (truth?.status === "ok") {
          rules = `\n\nWhat actually matters when choosing ${truth.category.replace(/-/g, " ")}, from the Axioms truth graph. Make the three options the real trade-offs these rules describe, in plain words and without any numbers:\n${truth.laws
            .slice(0, 6)
            .map((law) => `- ${law.text}`)
            .join("\n")}`;
        }
      }
      const raw = await askClaude<RawRound>(apiKey, INSTRUCTIONS, ROUND_SCHEMA, userMessageFor(kind, picks, ask, merchants, subject) + rules);
      const round = finishRound(raw, picks, merchants, simulated);
      if (round) return NextResponse.json({ round } satisfies AttuneResponse, { headers });
      console.error("Escape treasure: Claude's round could not be used", JSON.stringify(raw).slice(0, 400));
    } catch (caught) {
      console.error("Escape treasure: Claude did not answer", caught);
    }
  }
  const round = scriptedRound(picks, ask, merchants, simulated, subject);
  if (!round) return NextResponse.json({ error: "There is no treasure to throw" }, { status: 500 });
  return NextResponse.json({ round } satisfies AttuneResponse, { headers });
}
