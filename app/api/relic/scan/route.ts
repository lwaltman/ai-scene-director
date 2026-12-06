import { NextResponse } from "next/server";

import type { ScanResponse } from "@/lib/relic/commerce-types";
import { CommerceError, neonCommerce } from "@/lib/server/relic/commerce";

// Reads one merchant's current offers from the commerce source. The game
// calls this once per merchant in a mission, so each signal appears when its
// own answer arrives. A failure is returned as a failure: nothing here ever
// substitutes an invented offer.

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { merchant?: unknown } | null;
  const id = typeof body?.merchant === "string" ? body.merchant : "";
  const commerce = neonCommerce();
  const merchant = commerce.merchants().find((item) => item.id === id);
  if (!merchant) return NextResponse.json({ error: "Unknown merchant" }, { status: 400 });

  const headers = { "Cache-Control": "no-store, max-age=0" };
  try {
    const intel = await commerce.offers(merchant);
    return NextResponse.json({ intel } satisfies ScanResponse, { headers });
  } catch (caught) {
    if (caught instanceof CommerceError) {
      return NextResponse.json({ failure: caught.failure } satisfies ScanResponse, { headers });
    }
    console.error("Scan failed", caught);
    return NextResponse.json(
      {
        failure: { kind: "unavailable", message: "The commerce source could not answer." },
      } satisfies ScanResponse,
      { headers },
    );
  }
}
