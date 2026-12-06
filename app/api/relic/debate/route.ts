import Anthropic from "@anthropic-ai/sdk";
import { NextResponse } from "next/server";

import {
  type DebateCase,
  type GiftIdeas,
  ROUNDS,
  SIDE_NAMES,
  type Side,
  type Turn,
  admissible,
  positionLine,
  scriptedTurn,
  validIdeas,
} from "@/lib/relic/debate";

// The tribunal's two jobs. First, with { op: "ideas" }: given the request,
// who it is for and what the stores checked sell, name two different gifts
// to be argued over, one for each side. Then, one call per
// statement:
//
// One statement in the tribunal. NOVA and the Auditor are two separate calls
// to Claude with opposed briefs; neither sees the other's instructions or
// reasoning, only what the other has said aloud. Each must name the one piece
// of evidence its point rests on.
//
// What comes back is checked in code before it is shown: the evidence it
// cites must exist, and it may state no number that is not in the evidence.
// A statement that fails, or that does not arrive in time, is replaced by a
// plain one built from the evidence, and is marked as such.

const CLAUDE_MODEL = "claude-opus-5-5";
const TIMEOUT_MS = 9_000;

export const runtime = "nodejs";

const SCHEMA = {
  type: "object",
  properties: {
    text: { type: "string", description: "What you say aloud: one or two short sentences." },
    cite: { type: "string", description: "The id of the one piece of evidence your point rests on." },
  },
  required: ["text", "cite"],
  additionalProperties: false,
} as const;

const RULES = `Rules, which are checked by code after you answer:
- One or two short spoken sentences, under 170 characters in all. No lists, no stage directions.
- Your point must rest on exactly one piece of the evidence. Give its id in "cite".
- Every fact you state must be in the evidence. State no number, date, price or percentage that does not appear there, and do not round or convert one.
- You may not describe a product, a price or a saving beyond what the evidence says. No live price is known.
- If the other side has spoken, answer their last point first. You may grant a point that is true. Do not repeat a point already made by either side.
- Speak to the shopper, who is the judge.`;

const IDEAS_SCHEMA = {
  type: "object",
  properties: {
    subject: { type: "string", description: "Who the gift is for and the occasion, in a few words, such as: A gift for your music-loving brother" },
    nova_product: { type: "string", description: "The gift NOVA argues for: a kind of thing, in two to four plain words." },
    nova_store: { type: "string", description: "The id of a store on the list that sells it." },
    auditor_product: { type: "string", description: "The gift the Auditor argues for: a different kind of thing, in two to four plain words." },
    auditor_store: { type: "string", description: "The id of a store on the list that sells it." },
  },
  required: ["subject", "nova_product", "nova_store", "auditor_product", "auditor_store"],
  additionalProperties: false,
} as const;

const IDEAS_INSTRUCTIONS = `You set up an argument between two shopping advisers about WHAT TO BUY for someone. You are given what the shopper asked for, who it is for if they said, and the stores that were checked with what each sells.

1. "subject": who the gift is for, in a few words addressed to the shopper, such as "A gift for your music-loving brother". Under 60 characters.
2. Two DIFFERENT GIFTS that answer the request. They must be different kinds of thing, such as "wireless headphones" against "a portable speaker", or "running shoes" against "a running jacket". Never two versions of the same thing.
   - NOVA's: the one this person would be most delighted by, given what they are into.
   - The Auditor's: the more dependable choice: the one more likely to be used and less likely to disappoint.
3. Each is a kind of thing in two to four plain everyday words, the way a friend would say it. No brand names, no model names, no numbers, no prices, no technical terms.
4. Each must be something a store on the list sells, going by its "sells" list. Give that store's id. Prefer well-known kinds of product (headphones, speakers, running shoes, luggage, mattresses, skincare) over obscure ones.
5. Both must fit the request. If the request is about music, both are for a music lover.`;

// When the argument is about which product to buy.
const PRODUCT_BRIEFS: Record<Side, string> = {
  nova: `You are NOVA, the shopper's companion: warm, dry, quick, and on their side. You are arguing that the shopper should BUY YOUR GIFT, because it is the one this person would love. Your opponent, the Auditor, thinks you tell people what they want to hear. Say why your gift suits them, and where the Auditor's would fall flat.`,
  auditor: `You are the Auditor, a security intelligence: cold, exact, courteous, and unimpressed. You believe NOVA flatters shoppers. You are arguing that the shopper should BUY YOUR GIFT INSTEAD, because it is the more dependable choice: more likely to be used, less likely to disappoint. Point out what could go wrong with NOVA's gift. You are not cruel, and you do not exaggerate: an overstatement would be found out.`,
};

const PRODUCT_RULES = `
- This argument is about WHAT TO BUY THIS PERSON: your gift against the other one. Keep it at the level of two friends deciding on a present: what the gift is, why it suits this person, and what would go wrong with the other one.
- One plain reason per statement, in everyday words. No technical or engineering terms, no jargon, no detail a shopper would not care about. If a researched rule is technical, say what it means for the person in a few simple words; do not recite it.
- Stay on the request. If it is about someone who loves music, every point is about what a music lover would want.
- Do not argue about coupon codes, discounts or how many codes work. A store may be named once at most, only as where the gift can be bought.
- Under 150 characters in all.`;

const BRIEFS: Record<Side, string> = {
  nova: `You are NOVA, the shopper's companion: warm, dry, quick, and on their side. You are arguing FOR your recommendation, because it is the one that best fits what this shopper said they want. Your opponent, the Auditor, thinks you tell people what they want to hear. Show that your recommendation rests on the record.`,
  auditor: `You are the Auditor, a security intelligence: cold, exact, courteous, and unimpressed. You believe NOVA flatters shoppers. You are arguing AGAINST her recommendation and FOR your own position, because what matters is what has been proven at a real checkout, and how recently. Find the weakness in her offer that the evidence shows. You are not cruel, and you do not exaggerate: an overstatement would be found out.`,
};

function clean(value: unknown): DebateCase | null {
  const input = value as DebateCase | null;
  if (!input || !Array.isArray(input.evidence) || !input.nova || !input.auditor) return null;
  const evidence = input.evidence
    .filter((item) => item && typeof item.id === "string" && typeof item.text === "string")
    .slice(0, 12)
    .map((item) => ({ ...item, text: item.text.slice(0, 600), label: String(item.label ?? "").slice(0, 80) }));
  return evidence.length
    ? {
        ...input,
        about: input.about === "product" ? "product" : "offer",
        subject: String(input.subject ?? "").slice(0, 120),
        goal: String(input.goal ?? "").slice(0, 200),
        evidence,
      }
    : null;
}

/** Names the two gifts to be argued over. Answers { ideas: null } when it cannot. */
async function setUp(body: { goal?: unknown; subject?: unknown; stores?: unknown }) {
  const headers = { "Cache-Control": "no-store, max-age=0" };
  const stores = (Array.isArray(body.stores) ? (body.stores as { id?: unknown; name?: unknown; sells?: unknown }[]) : [])
    .filter((store) => typeof store?.id === "string" && typeof store?.name === "string")
    .slice(0, 12)
    .map((store) => ({
      id: String(store.id).slice(0, 60),
      name: String(store.name).slice(0, 40),
      sells: (Array.isArray(store.sells) ? store.sells : []).filter((item): item is string => typeof item === "string").slice(0, 8),
    }));
  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey || !stores.length) return NextResponse.json({ ideas: null }, { headers });
  const message = [
    `The shopper asked for: ${String(body.goal ?? "").slice(0, 240)}`,
    typeof body.subject === "string" && body.subject ? `It is for: ${body.subject.slice(0, 160)}` : "",
    "",
    `The stores that were checked:\n${JSON.stringify(stores)}`,
  ]
    .filter((line) => line !== "")
    .join("\n");
  try {
    const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
    const stream = client.messages.stream({
      model: CLAUDE_MODEL,
      max_tokens: 500,
      output_config: { effort: "low", format: { type: "json_schema", schema: IDEAS_SCHEMA } },
      system: IDEAS_INSTRUCTIONS,
      messages: [{ role: "user", content: message }],
    });
    const response = await stream.finalMessage();
    if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") {
      throw new Error(`Claude stopped with ${response.stop_reason}`);
    }
    const raw = JSON.parse(response.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("")) as Record<string, string>;
    const tidy = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();
    const ideas: GiftIdeas = {
      subject: tidy(raw.subject),
      nova: { product: tidy(raw.nova_product), store: tidy(raw.nova_store) },
      auditor: { product: tidy(raw.auditor_product), store: tidy(raw.auditor_store) },
    };
    if (validIdeas(ideas, stores.map((store) => store.id))) return NextResponse.json({ ideas }, { headers });
    console.error("Tribunal: the gifts proposed could not be used", JSON.stringify(raw).slice(0, 300));
  } catch (caught) {
    console.error("Tribunal: Claude did not set up the case", caught instanceof Error ? caught.message : caught);
  }
  return NextResponse.json({ ideas: null }, { headers });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as {
    op?: unknown;
    side?: unknown;
    case?: unknown;
    turns?: unknown;
    rounds?: unknown;
    goal?: unknown;
    subject?: unknown;
    stores?: unknown;
  } | null;
  if (body?.op === "ideas") return setUp(body);
  const rounds = typeof body?.rounds === "number" && body.rounds >= 1 && body.rounds <= ROUNDS ? Math.floor(body.rounds) : ROUNDS;
  const side: Side | null = body?.side === "nova" || body?.side === "auditor" ? body.side : null;
  const theCase = clean(body?.case);
  if (!side || !theCase) return NextResponse.json({ error: "No case to argue" }, { status: 400 });
  const turns = (Array.isArray(body?.turns) ? (body.turns as Turn[]) : [])
    .filter((turn) => (turn.side === "nova" || turn.side === "auditor") && typeof turn.text === "string")
    .slice(0, ROUNDS * 2);
  const round = Math.floor(turns.length / 2);
  const headers = { "Cache-Control": "no-store, max-age=0" };
  const fallback = scriptedTurn(theCase, side, round);

  const apiKey = process.env.ANTHROPIC_API_KEY?.trim();
  if (!apiKey) return NextResponse.json(fallback, { headers });

  const product = theCase.about === "product";
  const own = side === "nova" ? theCase.nova : theCase.auditor;
  const other = side === "nova" ? theCase.auditor : theCase.nova;
  const message = [
    `The shopper is looking for: ${theCase.goal}`,
    ...(product ? [`What is being decided: ${theCase.subject}`] : []),
    `${product ? "The product you say they should buy" : "Your position"}: ${positionLine(own)}`,
    `${product ? `The product ${SIDE_NAMES[side === "nova" ? "auditor" : "nova"]} says they should buy` : `${SIDE_NAMES[side === "nova" ? "auditor" : "nova"]}'s position`}: ${positionLine(other)}`,
    "",
    "The evidence. Both of you have the same evidence, and nothing else is known:",
    ...theCase.evidence.map((item) => `[${item.id}] (${item.source}) ${item.text}`),
    "",
    turns.length
      ? `What has been said so far:\n${turns.map((turn) => `${SIDE_NAMES[turn.side]}: ${turn.text}`).join("\n")}`
      : "Nothing has been said yet. You open.",
    "",
    `This is round ${round + 1} of ${rounds}.${round === rounds - 1 ? " It is your last word: make the point that matters most." : ""} Now speak.`,
  ].join("\n");

  try {
    const client = new Anthropic({ apiKey, timeout: TIMEOUT_MS, maxRetries: 0 });
    const stream = client.messages.stream({
      model: CLAUDE_MODEL,
      max_tokens: 400,
      output_config: { effort: "low", format: { type: "json_schema", schema: SCHEMA } },
      system: product ? `${PRODUCT_BRIEFS[side]}\n\n${RULES}${PRODUCT_RULES}` : `${BRIEFS[side]}\n\n${RULES}`,
      messages: [{ role: "user", content: message }],
    });
    const response = await stream.finalMessage();
    if (response.stop_reason === "refusal" || response.stop_reason === "max_tokens") {
      throw new Error(`Claude stopped with ${response.stop_reason}`);
    }
    const raw = JSON.parse(response.content.flatMap((block) => (block.type === "text" ? [block.text] : [])).join("")) as {
      text?: string;
      cite?: string;
    };
    const text = String(raw.text ?? "").replace(/\s+/g, " ").trim();
    const cite = String(raw.cite ?? "").replace(/[[\]]/g, "").trim();
    if (admissible(theCase, text, cite)) {
      return NextResponse.json({ side, text, cite, engine: "claude" } satisfies Turn, { headers });
    }
    console.error("Tribunal: statement not admissible, replaced", JSON.stringify(raw).slice(0, 300));
  } catch (caught) {
    console.error("Tribunal: Claude did not answer", caught instanceof Error ? caught.message : caught);
  }
  return NextResponse.json(fallback, { headers });
}
