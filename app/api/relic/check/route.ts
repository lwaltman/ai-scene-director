import { NextResponse } from "next/server";

import type { ClaimCheck } from "@/lib/relic/commerce-types";
import { checkClaim } from "@/lib/server/relic/claims";

// "Is this claim real?": axioms_check on the truth server. Post { claim } to
// start a check, then { checkId } to ask how it is going while it is pending.
// The graph's answer is returned as it is.

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { claim?: unknown; checkId?: unknown; category?: unknown } | null;
  const claim = typeof body?.claim === "string" ? body.claim.replace(/\s+/g, " ").trim().slice(0, 2_000) : "";
  const checkId = typeof body?.checkId === "string" && /^chk_[0-9a-f]{32}$/.test(body.checkId) ? body.checkId : "";
  const category = typeof body?.category === "string" ? body.category.trim().slice(0, 80) : "";
  if (!claim && !checkId) return NextResponse.json({ error: "Nothing to check" }, { status: 400 });
  const answer: ClaimCheck = await checkClaim(checkId ? { checkId } : { claim, ...(category ? { category } : {}) });
  return NextResponse.json(answer, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
