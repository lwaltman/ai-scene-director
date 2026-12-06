import { NextResponse } from "next/server";

import { commerceProvider } from "@/lib/server/commerce";

export const runtime = "nodejs";

// The catalogue the boulevard is showing: products with their merchant's best
// current offer. Promo codes are not included; see /api/commerce/reveal.
export async function POST() {
  try {
    const catalogue = await commerceProvider().catalogue();
    return NextResponse.json(catalogue, {
      headers: { "Cache-Control": "no-store, max-age=0" },
    });
  } catch (caught) {
    console.error("Commerce search failed", caught);
    return NextResponse.json(
      { error: caught instanceof Error ? caught.message : "Commerce search failed" },
      { status: 502 },
    );
  }
}
