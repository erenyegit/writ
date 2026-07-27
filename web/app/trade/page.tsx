"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { erc20Abi, maxUint256 } from "viem";
import {
  useAccount,
  useReadContract,
  useWaitForTransactionReceipt,
  useWriteContract,
} from "wagmi";

import { coreAbi } from "@/lib/abi";
import { CORE_ADDRESS, EXPLORER_URL, USDC_ADDRESS, isConfigured } from "@/lib/addresses";
import { getMarket, getQuote, type Market, type SignedQuote } from "@/lib/api";
import { fmtTs, fmtUsd, fmtUsdc } from "@/lib/format";

type Side = "put" | "call";

export default function TradePage() {
  const { address, isConnected } = useAccount();

  const [market, setMarket] = useState<Market | null>(null);
  const [marketError, setMarketError] = useState<string | null>(null);
  const [side, setSide] = useState<Side>("put");
  const [strike, setStrike] = useState<number | null>(null);
  const [cap, setCap] = useState<number | null>(null);
  const [qty, setQty] = useState("0.1");
  const [expiry, setExpiry] = useState<number | null>(null);
  const [quote, setQuote] = useState<SignedQuote | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [quoting, setQuoting] = useState(false);

  // ------------------------------------------------------------ market data

  useEffect(() => {
    let alive = true;
    const load = () =>
      getMarket()
        .then((m) => {
          if (!alive) return;
          setMarket(m);
          setMarketError(null);
          setStrike((s) => s ?? m.strikes[Math.floor(m.strikes.length / 2) - 1] ?? null);
          setExpiry((e) => e ?? m.expiries[1] ?? m.expiries[0] ?? null);
        })
        .catch((e) => alive && setMarketError(e.message));
    load();
    const t = setInterval(load, 30_000);
    return () => {
      alive = false;
      clearInterval(t);
    };
  }, []);

  // Default cap: two ladder steps above strike.
  useEffect(() => {
    if (side !== "call" || !market || !strike) return;
    const above = market.strikes.filter((s) => s > strike);
    setCap(above[1] ?? above[0] ?? null);
  }, [side, strike, market]);

  // ------------------------------------------------------------ quoting

  const qtyNum = Number(qty);
  const paramsReady =
    !!address &&
    !!strike &&
    !!expiry &&
    qtyNum > 0 &&
    (side === "put" || (!!cap && cap > (strike ?? 0)));

  const refreshQuote = useCallback(() => {
    if (!paramsReady || !address || !strike || !expiry) return;
    setQuoting(true);
    getQuote({
      writer: address,
      isPut: side === "put",
      strike,
      cap: side === "call" ? cap! : undefined,
      qty: qtyNum,
      expiry,
    })
      .then((q) => {
        setQuote(q);
        setQuoteError(null);
      })
      .catch((e) => {
        setQuote(null);
        setQuoteError(e.message);
      })
      .finally(() => setQuoting(false));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [address, side, strike, cap, qtyNum, expiry, paramsReady]);

  useEffect(() => {
    refreshQuote();
    const t = setInterval(refreshQuote, 20_000);
    return () => clearInterval(t);
  }, [refreshQuote]);

  // ------------------------------------------------------------ allowance + txs

  const collateral = quote ? BigInt(quote.meta.collateralUsdc) : 0n;

  const { data: allowance, refetch: refetchAllowance } = useReadContract({
    abi: erc20Abi,
    address: USDC_ADDRESS,
    functionName: "allowance",
    args: address ? [address, CORE_ADDRESS] : undefined,
    query: { enabled: !!address && isConfigured() },
  });

  const { data: usdcBalance } = useReadContract({
    abi: erc20Abi,
    address: USDC_ADDRESS,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: !!address },
  });

  const needsApproval = allowance !== undefined && quote !== null && allowance < collateral;

  const { writeContract: approve, data: approveHash, isPending: approving } = useWriteContract();
  const { isSuccess: approved } = useWaitForTransactionReceipt({ hash: approveHash });
  useEffect(() => {
    if (approved) refetchAllowance();
  }, [approved, refetchAllowance]);

  const {
    writeContract: sell,
    data: sellHash,
    isPending: selling,
    error: sellError,
    reset: resetSell,
  } = useWriteContract();
  const { isSuccess: sold } = useWaitForTransactionReceipt({ hash: sellHash });

  const onApprove = () =>
    approve({
      abi: erc20Abi,
      address: USDC_ADDRESS,
      functionName: "approve",
      args: [CORE_ADDRESS, maxUint256],
    });

  const onSell = () => {
    if (!quote) return;
    const q = quote.quote;
    sell({
      abi: coreAbi,
      address: CORE_ADDRESS,
      functionName: "writeOption",
      args: [
        {
          writer: q.writer,
          isPut: q.isPut,
          strike: BigInt(q.strike),
          cap: BigInt(q.cap),
          qty: BigInt(q.qty),
          expiry: BigInt(q.expiry),
          premium: BigInt(q.premium),
          quoteDeadline: BigInt(q.quoteDeadline),
          nonce: BigInt(q.nonce),
        },
        quote.signature,
      ],
    });
  };

  // ------------------------------------------------------------ render

  const spot = market?.spotUsd;

  return (
    <div className="space-y-6 pt-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-white">Sell BTC options</h1>
        <div className="flex gap-2">
          <span className="chip">
            BTC {spot ? fmtUsd(spot, 0) : "…"} <span className="text-slate-500">Pyth</span>
          </span>
          <span className="chip">IV {market ? `${(market.ivAnnualized * 100).toFixed(0)}%` : "…"}</span>
          <span className="chip">Fees & premiums in USDC</span>
        </div>
      </div>

      {!isConfigured() && (
        <div className="card border-amber-500/40 p-4 text-sm text-amber-300">
          Contracts are not configured — set NEXT_PUBLIC_CORE_ADDRESS after deployment.
        </div>
      )}
      {marketError && (
        <div className="card border-rose-500/40 p-4 text-sm text-rose-300">
          Pricing service unreachable: {marketError}. Start it with{" "}
          <code className="font-mono">pnpm pricing:dev</code>.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
        {/* ---------------------------------------------------- form */}
        <div className="card space-y-5 p-6">
          <div>
            <span className="label">Strategy</span>
            <div className="grid grid-cols-2 gap-2">
              <button
                className={side === "put" ? "btn-primary" : "btn-ghost"}
                onClick={() => setSide("put")}
              >
                Cash-secured put
              </button>
              <button
                className={side === "call" ? "btn-primary" : "btn-ghost"}
                onClick={() => setSide("call")}
              >
                Capped call
              </button>
            </div>
            <p className="mt-2 text-xs text-slate-500">
              {side === "put"
                ? "You agree to buy BTC exposure at the strike. Collateral: strike × size. You keep the premium either way."
                : "You sell upside between strike and cap. Collateral: (cap − strike) × size. You keep the premium either way."}
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <span className="label">Strike</span>
              <select
                className="field"
                value={strike ?? ""}
                onChange={(e) => setStrike(Number(e.target.value))}
              >
                {market?.strikes.map((s) => (
                  <option key={s} value={s}>
                    {fmtUsd(s, 0)}
                    {spot ? ` (${((s / spot - 1) * 100).toFixed(1)}%)` : ""}
                  </option>
                ))}
              </select>
            </div>

            {side === "call" && (
              <div>
                <span className="label">Cap</span>
                <select
                  className="field"
                  value={cap ?? ""}
                  onChange={(e) => setCap(Number(e.target.value))}
                >
                  {market?.strikes
                    .filter((s) => strike && s > strike)
                    .map((s) => (
                      <option key={s} value={s}>
                        {fmtUsd(s, 0)}
                      </option>
                    ))}
                </select>
              </div>
            )}

            <div>
              <span className="label">Size (BTC)</span>
              <input
                className="field"
                type="number"
                min="0.001"
                step="0.01"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
            </div>

            <div>
              <span className="label">Expiry (08:00 UTC)</span>
              <select
                className="field"
                value={expiry ?? ""}
                onChange={(e) => setExpiry(Number(e.target.value))}
              >
                {market?.expiries.map((t) => (
                  <option key={t} value={t}>
                    {fmtTs(t)}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* ---------------------------------------------------- quote panel */}
        <div className="card flex flex-col p-6">
          <h2 className="mb-4 font-semibold text-white">Desk quote</h2>

          {!isConnected ? (
            <p className="text-sm text-slate-400">Connect your wallet to get a quote.</p>
          ) : quoteError ? (
            <p className="text-sm text-rose-300">{quoteError}</p>
          ) : !quote ? (
            <p className="text-sm text-slate-400">{quoting ? "Quoting…" : "Set parameters to quote."}</p>
          ) : (
            <div className="space-y-3 text-sm">
              <Row label="You receive now" strong>
                {fmtUsdc(BigInt(quote.quote.premium))}
              </Row>
              <Row label="Collateral to lock">{fmtUsdc(collateral)}</Row>
              <Row label="Fair value (BS)">{fmtUsd(quote.meta.fairValueUsd)}</Row>
              <Row label="Quote valid until">{fmtTs(Number(quote.quote.quoteDeadline))}</Row>
              {usdcBalance !== undefined && (
                <Row label="Your USDC">{fmtUsdc(usdcBalance)}</Row>
              )}

              <div className="pt-2">
                {needsApproval ? (
                  <button className="btn-primary w-full" disabled={approving} onClick={onApprove}>
                    {approving ? "Approving…" : "Approve USDC"}
                  </button>
                ) : (
                  <button
                    className="btn-primary w-full"
                    disabled={selling || !isConfigured()}
                    onClick={onSell}
                  >
                    {selling
                      ? "Selling…"
                      : `Sell ${side} · earn ${fmtUsdc(BigInt(quote.quote.premium))}`}
                  </button>
                )}
              </div>

              {sellError && (
                <p className="break-all text-xs text-rose-300">
                  {sellError.message.split("\n")[0]}
                </p>
              )}
              {sold && sellHash && (
                <div className="rounded-xl border border-mint-500/40 bg-mint-500/10 p-3 text-xs">
                  <div className="mb-1 font-semibold text-mint-300">
                    Filled — finalized in under a second on Arc.
                  </div>
                  <a
                    className="text-mint-400 underline"
                    href={`${EXPLORER_URL}/tx/${sellHash}`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    View on Arcscan
                  </a>
                  <button
                    className="ml-3 text-slate-400 underline"
                    onClick={() => {
                      resetSell();
                      refreshQuote();
                    }}
                  >
                    New trade
                  </button>
                </div>
              )}
            </div>
          )}

          <p className="mt-auto pt-4 text-[11px] leading-relaxed text-slate-500">
            Quotes are signed by the desk and verified on-chain. Settlement uses Pyth's first
            published price after expiry — claiming later never changes the outcome.
          </p>
        </div>
      </div>
    </div>
  );
}

function Row({
  label,
  children,
  strong,
}: {
  label: string;
  children: React.ReactNode;
  strong?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-slate-400">{label}</span>
      <span className={strong ? "text-base font-semibold text-mint-300" : "text-slate-200"}>
        {children}
      </span>
    </div>
  );
}
