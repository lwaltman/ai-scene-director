import { NextResponse } from "next/server";

import type { CheckoutHandoff } from "@/lib/relic/commerce-types";
import { resolveCheckout } from "@/lib/server/relic/checkout";
import { neonCommerce } from "@/lib/server/relic/commerce";

// "Get me to checkout": axioms_resolve_checkout for one merchant from the
// commerce source's own list. Whatever SimplyCodes answers is returned as it
// is, including a refusal. Nothing is made up in its place.

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { merchant?: unknown } | null;
  const id = typeof body?.merchant === "string" ? body.merchant : "";
  const merchant = neonCommerce().merchants().find((item) => item.id === id);
  if (!merchant) return NextResponse.json({ error: "Unknown merchant" }, { status: 400 });
  const handoff: CheckoutHandoff = await resolveCheckout(merchant);
  return NextResponse.json(handoff, { headers: { "Cache-Control": "no-store, max-age=0" } });
}
