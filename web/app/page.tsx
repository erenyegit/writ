"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useReadContracts } from "wagmi";

import { coreAbi } from "@/lib/abi";
import { CORE_ADDRESS, isConfigured } from "@/lib/addresses";
import { getMarket, type Market } from "@/lib/api";
import { fmtUsd, fmtUsdc } from "@/lib/format";

const faq: [string, string][] = [
  [
    "which pyth price settles my option?",
    "the first btc/usd price pyth publishes at or after your expiry timestamp. this is enforced by pyth's parsePriceFeedUpdatesUnique — neither you nor the desk can pick a different tick, and settling later never changes the outcome.",
  ],
  [
    "does any btc ever change hands?",
    "no. positions are cash-settled: at expiry the price difference is paid in usdc out of the locked collateral. btc is only the reference price.",
  ],
  [
    "what if the oracle is late or down?",
    "settlement can be triggered any time after expiry using pyth's archived data, and the price is still the first tick after expiry — so waiting costs nothing. as a documented mvp escape hatch, the owner can settle manually only after a 3-day delay.",
  ],
  [
    "can i close a position early?",
    "not in this mvp — positions run to expiry. your maximum loss is fixed the moment you open, so there is nothing to manage in between.",
  ],
  [
    "how is the desk's price set?",
    "a black-scholes engine prices each quote from live pyth spot; the desk bids below fair value (its spread), which is shown on the ticket. every quote is eip-712 signed, verified on-chain, single-use, and expires in 60 seconds.",
  ],
  [
    "what if the desk goes offline?",
    "open positions are untouched — collateral sits in the contract and settlement only needs the oracle. you just can't open new positions until quoting resumes.",
  ],
];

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
              EARN UPFRONT
              <br />
              PREMIUM<span className="text-arc-400">.</span> IN USDC
              <span className="text-arc-400">.</span>
            </h1>
            <p className="max-w-md text-steel-400">
              Pick a strike and expiry. Lock USDC collateral, sell a fully collateralized BTC
              option, and the premium lands in your wallet instantly.
            </p>
            <p className="max-w-md text-[12px] text-steel-500">
              Your final result depends on the BTC price at expiry — maximum loss is always
              capped at the collateral you post.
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
          ["testnet desk liquidity", deskBalance !== undefined ? fmtUsdc(deskBalance) : "—"],
          ["testnet open collateral", openCollateral !== undefined ? fmtUsdc(openCollateral) : "—"],
          ["settlement oracle", "pyth · first tick after expiry"],
          ["collateralization", "100% · loss capped at posted collateral"],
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

        <div className="thead hidden grid-cols-[1.2fr_2.2fr_1.2fr_1fr_auto] sm:grid">
          <span>strategy</span>
          <span>outcome</span>
          <span>max collateral</span>
          <span>premium</span>
          <span />
        </div>

        {[
          {
            name: "cash-secured put",
            desc: "keep the full premium if btc expires at or above your strike.",
            sub: "below it, settlement is deducted from your usdc collateral.",
            coll: "strike × size",
            side: "put",
          },
          {
            name: "capped call",
            desc: "keep the full premium if btc expires at or below your strike.",
            sub: "above it, settlement is deducted until your cap — and stops there.",
            coll: "(cap − strike) × size",
            side: "call",
          },
        ].map((p) => (
          <div key={p.side} className="trow grid-cols-1 sm:grid-cols-[1.2fr_2.2fr_1.2fr_1fr_auto]">
            <span className="font-semibold text-white">{p.name}</span>
            <span>
              <span className="font-medium text-white">{p.desc}</span>{" "}
              <span className="text-[12px] text-steel-400">{p.sub}</span>
            </span>
            <span>
              <span className="num rounded border border-hairline bg-ink-800 px-1.5 py-0.5 text-[12px] text-steel-300">
                {p.coll}
              </span>
            </span>
            <span className="num tick">paid upfront in usdc</span>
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
              ["04", "at expiry: pyth fixes the settlement price, the contract handles the rest"],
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
              ["usdc is gas", "collateral, premiums, payouts and fees — one asset", ""],
              ["deterministic finality", "trades are final on inclusion, under a second", ""],
              ["oracle-true settlement", "when you claim can never change what you get", ""],
              [
                "confidential positions",
                "position sizes go private as arc's privacy stack ships",
                "planned",
              ],
            ].map(([k, v, tag]) => (
              <div key={k} className="flex gap-4 border-b border-hairline pb-4 last:border-0 last:pb-0">
                <span className="dot mt-1.5 shrink-0 bg-arc-500" />
                <div>
                  <div className="font-semibold text-white">
                    {k}
                    {tag && (
                      <span className="ml-2 rounded border border-amber/40 px-1.5 py-0.5 text-[9px] font-medium uppercase tracking-wider text-amber">
                        {tag}
                      </span>
                    )}
                  </div>
                  <div className="text-steel-400">{v}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ------------------------------------------------------------ faq */}
      <section className="panel overflow-hidden">
        <div className="border-b border-hairline px-4 py-3">
          <span className="micro-amber">{"~/faq"}</span>
        </div>
        <div className="divide-y divide-[rgba(148,163,184,0.1)]">
          {faq.map(([q, a]) => (
            <details key={q} className="group px-5 py-4">
              <summary className="flex cursor-pointer items-center justify-between gap-4 text-[13px] text-steel-300 transition hover:text-white">
                {q}
                <span className="num text-steel-500 transition group-open:rotate-45">+</span>
              </summary>
              <p className="mt-3 max-w-3xl text-[12px] leading-relaxed text-steel-400">{a}</p>
            </details>
          ))}
        </div>
      </section>
    </div>
  );
}
