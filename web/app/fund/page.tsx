"use client";

import { useState } from "react";

import { CctpTransfer } from "@/components/CctpTransfer";
import { GatewayBalance } from "@/components/GatewayBalance";

type Method = "cctp" | "gateway";

export default function FundPage() {
  const [method, setMethod] = useState<Method>("cctp");

  return (
    <div className="space-y-6 pt-8">
      <div>
        <div className="micro-amber mb-2">{"~/fund"}</div>
        <h1 className="display text-2xl">BRING USDC TO ARC</h1>
        <p className="mt-3 max-w-2xl text-steel-400">
          writ settles in usdc on arc, so usdc held anywhere else cannot back a position. both
          routes below are circle&apos;s own, and both land native usdc — the same asset that pays
          for gas here.
        </p>
      </div>

      <div className="seg max-w-md">
        <button data-active={method === "cctp"} onClick={() => setMethod("cctp")}>
          cctp · one-off
        </button>
        <button data-active={method === "gateway"} onClick={() => setMethod("gateway")}>
          gateway · balance
        </button>
      </div>

      {method === "cctp" ? <CctpTransfer /> : <GatewayBalance />}
    </div>
  );
}
