import { NextResponse } from "next/server";

import { deskConfig } from "@/lib/desk/config";
import { getSpot, pythSpotError } from "@/lib/desk/price";
import { quoterAddress } from "@/lib/desk/quote";

export const dynamic = "force-dynamic";

export async function GET() {
  // A lapsed oracle key should be visible here without taking the site down.
  const price = await getSpot()
    .then((s) => ({ priceSource: s.source, spotUsd: Math.round(s.usd) }))
    .catch((e: Error) => ({ priceSource: null, priceError: e.message }));

  return NextResponse.json({
    ok: true,
    quoter: quoterAddress,
    chainId: deskConfig.chainId,
    ...price,
    /** Settlement data still needs Pyth; a non-null value here means it is broken. */
    pythError: pythSpotError(),
  });
}
