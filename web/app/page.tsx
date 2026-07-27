"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useReadContracts } from "wagmi";

import { coreAbi } from "@/lib/abi";
import { CORE_ADDRESS, isConfigured } from "@/lib/addresses";
import { getMarket, type Market } from "@/lib/api";
import { fmtUsd, fmtUsdc } from "@/lib/format";

export default function EarnPage() {
  const [market, setMarket] = useState<Market | null>(null);

  useEffect(() => {
    let alive = true;
    const load = () => getMarket().then((m) => alive && setMarket(m)).catch(() => {});
    load();
    const t = setInterval(load, 20_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  const { data: deskStats } = useReadContracts({
    contracts: [
      { abi: coreAbi, address: CORE_ADDRESS, functionName: "deskBalance" },
      { abi: coreAbi, address: CORE_ADDRESS, functionName: "totalOpenCollateral" },
    ],
    query: { enabled: isConfigured(), refetchInterval: 15_000 },
  });
  const deskBalance = deskStats?.[0]?.result as bigint | undefined;
  const openCollateral = deskStats?.[1]?.result as bigint | undefined;

  return (
    <div className="space-y-10 pt-10">
      {/* ------------------------------------------------------------ hero */}
      <section className="panel relative overflow-hidden">
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            backgroundImage:
              "radial-gradient(ellipse 60% 80% at 85% 20%, rgba(61,111,232,0.18), transparent), repeating-linear-gradient(90deg, rgba(148,163,184,0.04) 0 1px, transparent 1px 80px)",
          }}
        />
        <div className="relative flex flex-col justify-between gap-8 p-8 sm:p-10 lg:flex-row lg:items-end">
          <div className="max-w-xl space-y-5">
            <div className="micro-amber">{"{ options desk · arc l1 }"}</div>
            <h1 className="display text-4xl leading-[1.05] sm:text-5xl">
              EARN YIELD
              <br />
              UPFRONT<span className="text-arc-400">.</span> IN USDC
              <span className="text-arc-400">.</span>
            </h1>
            <p className="max-w-md text-steel-400">
              Pick a strike. Sell a fully collateralized BTC option. The premium hits your
              wallet the moment the trade clears — settlement is the oracle's job, not yours.
            </p>
            <div className="flex gap-3 pt-1">
              <Link href="/trade" className="btn-primary btn-lg">
                sell options
              </Link>
              <Link href="/positions" className="btn-ghost btn-lg">
                positions
              </Link>
            </div>
          </div>

          <div className="shrink-0 space-y-1 text-right">
            <div className="micro">btc / usd · pyth</div>
            <div className="num display text-4xl">
              {market ? fmtUsd(market.spotUsd, 0) : "—"}
            </div>
            <div className="micro">
              iv {market ? `${(market.ivAnnualized * 100).toFixed(0)}%` : "—"} · finality
              &lt;1s · gas in usdc
            </div>
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ stats */}
      <section className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-hairline bg-ink-700/30 lg:grid-cols-4">
        {[
          ["desk liquidity", deskBalance !== undefined ? fmtUsdc(deskBalance) : "—"],
          ["open collateral", openCollateral !== undefined ? fmtUsdc(openCollateral) : "—"],
          ["settlement oracle", "pyth · first tick after expiry"],
          ["collateralization", "100% · no liquidations"],
        ].map(([k, v]) => (
          <div key={k} className="bg-ink-900 px-5 py-4">
            <div className="micro mb-1.5">{k}</div>
            <div className="num text-[15px] text-white">{v}</div>
          </div>
        ))}
      </section>

      {/* ------------------------------------------------------------ products */}
      <section className="panel overflow-hidden">
        <div className="flex items-center justify-between border-b border-hairline px-4 py-3">
          <span className="micro-amber">{"~/products"}</span>
          <span className="micro">cash-settled · european · usdc collateral</span>
        </div>

        <div className="thead hidden grid-cols-[1.2fr_2fr_1.2fr_1fr_auto] sm:grid">
          <span>strategy</span>
          <span>you agree to</span>
          <span>collateral</span>
          <span>premium</span>
          <span />
        </div>

        {[
          {
            name: "cash-secured put",
            desc: "buy the dip at your strike — paid to wait",
            coll: "strike × size",
            side: "put",
          },
          {
            name: "capped call",
            desc: "sell upside between strike and cap",
            coll: "(cap − strike) × size",
            side: "call",
          },
        ].map((p) => (
          <div key={p.side} className="trow grid-cols-1 sm:grid-cols-[1.2fr_2fr_1.2fr_1fr_auto]">
            <span className="font-semibold text-white">{p.name}</span>
            <span className="text-steel-400">{p.desc}</span>
            <span className="num text-steel-300">{p.coll}</span>
            <span className="num tick">instant, upfront</span>
            <Link href={`/trade?side=${p.side}`} className="btn-ghost">
              sell {p.side}s
            </Link>
          </div>
        ))}
      </section>

      {/* ------------------------------------------------------------ mechanics */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="panel p-6">
          <div className="micro-amber mb-5">{"~/how-it-works"}</div>
          <ol className="space-y-4">
            {[
              ["01", "request a quote — black-scholes priced against live pyth spot"],
              ["02", "desk signs it. contract verifies the signature on-chain"],
              ["03", "collateral locks, premium lands in your wallet. same block"],
              ["04", "after expiry: first pyth tick at/after expiry settles the trade"],
            ].map(([n, s]) => (
              <li key={n} className="flex gap-4 border-b border-hairline pb-4 last:border-0 last:pb-0">
                <span className="num text-arc-400">{n}</span>
                <span className="text-steel-300">{s}</span>
              </li>
            ))}
          </ol>
        </div>

        <div className="panel p-6">
          <div className="micro-amber mb-5">{"~/why-arc"}</div>
          <div className="space-y-4">
            {[
              ["usdc is gas", "collateral, premiums, payouts and fees — one asset"],
              ["deterministic finality", "trades are final on inclusion, under a second"],
              ["oracle-true settlement", "when you claim can never change what you get"],
              ["privacy roadmap", "position sizes go confidential as arc's privacy stack ships"],
            ].map(([k, v]) => (
              <div key={k} className="flex gap-4 border-b border-hairline pb-4 last:border-0 last:pb-0">
                <span className="dot mt-1.5 shrink-0 bg-arc-500" />
                <div>
                  <div className="font-semibold text-white">{k}</div>
                  <div className="text-steel-400">{v}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
