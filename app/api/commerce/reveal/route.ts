import { NextResponse } from "next/server";

import { commerceProvider } from "@/lib/server/commerce";

export const runtime = "nodejs";

// Hands over one promo code when the shopper asks to reveal it. Codes stay on
// the server until then.
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { offerId?: unknown } | null;
  const offerId = typeof body?.offerId === "string" ? body.offerId.trim() : "";
  if (!offerId || offerId.length > 200) {
    return NextResponse.json({ error: "An offer id is required" }, { status: 400 });
  }
  try {
    const provider = commerceProvider();
    const revealed = await provider.revealOffer(offerId);
    if (!revealed) {
      return NextResponse.json(
        { error: "That offer is no longer available" },
        { status: 404 },
      );
    }
    return NextResponse.json(
      { ...revealed, source: provider.source },
      { headers: { "Cache-Control": "no-store, max-age=0" } },
    );
  } catch (caught) {
    console.error("Offer reveal failed", caught);
    return NextResponse.json({ error: "Could not reveal that offer" }, { status: 502 });
  }
}
