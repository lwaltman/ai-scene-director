import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import { NextResponse } from "next/server";

import { commerceProvider } from "@/lib/server/commerce";
import {
  type ConciergeRequest,
  INSTRUCTIONS,
  type RawTurn,
  TURN_SCHEMA,
  finishTurn,
  keywordTurn,
  userMessageFor,
} from "@/lib/server/concierge";

// Reads a shopping intent or a typed direction and says how the boulevard
// should respond. Like the director route, Claude answers when
// ANTHROPIC_API_KEY is set and Gemini otherwise. If neither answers in time
// the keyword concierge does, so the street always personalises.
const CLAUDE_MODEL = "claude-opus-5-5";
const GEMINI_MODEL = "gemini-3.5-flash";
const TIMEOUT_MS = 20_000;
const MAX_MESSAGE_CHARS = 400;

export const runtime = "nodejs";

async function askClaude(apiKey: string, userMessage: string) {
  const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
  // Streamed, then collected, like the director route.
  const stream = client.messages.stream({
    model: CLAUDE_MODEL,
    max_tokens: 2_000,
    output_config: {
      effort: "low",
      format: { type: "json_schema", schema: TURN_SCHEMA },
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
  return JSON.parse(text) as RawTurn;
}

async function askGemini(apiKey: string, userMessage: string) {
  const ai = new GoogleGenAI({ apiKey });
  const response = await ai.models.generateContent({
    model: GEMINI_MODEL,
    contents: userMessage,
    config: {
      systemInstruction: INSTRUCTIONS,
      responseMimeType: "application/json",
      responseJsonSchema: TURN_SCHEMA,
      maxOutputTokens: 2_000,
      abortSignal: AbortSignal.timeout(TIMEOUT_MS),
    },
  });
  if (!response.text?.trim()) throw new Error("Gemini returned no text");
  return JSON.parse(response.text) as RawTurn;
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as ConciergeRequest | null;
  const intent = typeof body?.intent === "string" ? body.intent.trim() : "";
  const direction = typeof body?.direction === "string" ? body.direction.trim() : "";
  if ((!intent && !direction) || (intent + direction).length > MAX_MESSAGE_CHARS) {
    return NextResponse.json(
      { error: "A shopping intent or a direction is required" },
      { status: 400 },
    );
  }
  const ask: ConciergeRequest = {
    intent: intent || undefined,
    direction: direction || undefined,
    state: body?.state && typeof body.state === "object" ? body.state : undefined,
  };

  let products;
  try {
    ({ products } = await commerceProvider().catalogue());
  } catch (caught) {
    console.error("Concierge could not load the catalogue", caught);
    return NextResponse.json(
      { error: caught instanceof Error ? caught.message : "Commerce data is unavailable" },
      { status: 502 },
    );
  }

  const headers = { "Cache-Control": "no-store, max-age=0" };
  const userMessage = userMessageFor(ask, products);
  const anthropicKey = process.env.ANTHROPIC_API_KEY?.trim();
  const geminiKey = process.env.GEMINI_API_KEY?.trim();

  if (anthropicKey) {
    try {
      const raw = await askClaude(anthropicKey, userMessage);
      return NextResponse.json(finishTurn(raw, ask, products, "claude"), { headers });
    } catch (caught) {
      console.error("Concierge: Claude did not answer", caught);
    }
  }
  if (geminiKey) {
    try {
      const raw = await askGemini(geminiKey, userMessage);
      return NextResponse.json(finishTurn(raw, ask, products, "gemini"), { headers });
    } catch (caught) {
      console.error("Concierge: Gemini did not answer", caught);
    }
  }
  return NextResponse.json(keywordTurn(ask, products), { headers });
}
