import { NextResponse } from "next/server";

import type { TruthPack } from "@/lib/relic/commerce-types";
import { consultTruth } from "@/lib/server/relic/truth";

// What actually matters when choosing in a category, from the Axioms truth
// graph (axioms_consult at https://mcp.axioms.ai/mcp). Whatever Axioms says
// is returned as it is, including that it does not cover the category.

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { topic?: unknown; question?: unknown } | null;
  const topic = typeof body?.topic === "string" ? body.topic : "";
  const question = typeof body?.question === "string" ? body.question : "";
  const pack: TruthPack = await consultTruth(topic, question);
  return NextResponse.json(pack, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
