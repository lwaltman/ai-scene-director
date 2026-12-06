import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";

import { cleanTaste } from "@/lib/relic/taste";
import { neonCommerce } from "@/lib/server/relic/commerce";
import {
  EXPEDITION_SCHEMA,
  INSTRUCTIONS,
  type RawExpedition,
  defaultExpedition,
  finishExpedition,
  keywordExpedition,
  userMessageFor,
} from "@/lib/server/relic/game-master";

// Turns the player's request into an expedition. With no request it returns
// the opening expedition at once. Claude writes it when ANTHROPIC_API_KEY is
// set; otherwise, or if Claude does not answer in time, the keyword Game
// Master does, so an expedition always starts.
const CLAUDE_MODEL = "claude-opus-5-5";
const TIMEOUT_MS = 20_000;
const MAX_REQUEST_CHARS = 300;

export const runtime = "nodejs";

async function askClaude(apiKey: string, userMessage: string) {
  const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
  const stream = client.messages.stream({
    model: CLAUDE_MODEL,
    max_tokens: 1_500,
    output_config: {
      effort: "low",
      format: { type: "json_schema", schema: EXPEDITION_SCHEMA },
    },
    system: INSTRUCTIONS,
    messages: [{ role: "user", content: userMessage }],
  });
  const response = await stream.finalMessage();
  if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") {
    throw new Error(`Claude stopped with ${response.stop_reason}`);
  }
  const text = response.content
    .flatMap((block) => (block.type === "text" ? [block.text] : []))
    .join("");
  return JSON.parse(text) as RawExpedition;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { request?: unknown; taste?: unknown } | null;
  const ask = typeof body?.request === "string" ? body.request.trim().slice(0, MAX_REQUEST_CHARS) : "";
  const commerce = neonCommerce();
  const headers = { "Cache-Control": "no-store, max-age=0" };
  if (!ask) return NextResponse.json(defaultExpedition(commerce.mode), { headers });

  const merchants = commerce.merchants();
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (apiKey) {
    try {
      const raw = await askClaude(apiKey, userMessageFor(ask, merchants, cleanTaste(body?.taste)));
      return NextResponse.json(finishExpedition(raw, ask, merchants, "claude", commerce.mode), {
        headers,
      });
    } catch (caught) {
      console.error("Game Master: Claude did not answer", caught);
    }
  }
  return NextResponse.json(keywordExpedition(ask, merchants, commerce.mode), { headers });
}
