"use client";

import { useCallback, useEffect, useState } from "react";
import { erc20Abi } from "viem";
import { readContract, waitForTransactionReceipt } from "wagmi/actions";
import { useAccount, useSwitchChain, useWriteContract } from "wagmi";

import { EXPLORER_URL, USDC_ADDRESS } from "@/lib/addresses";
import { arcTestnet } from "@/lib/chain";
import {
  ARC_DOMAIN,
  FINALITY,
  MESSAGE_TRANSMITTER,
  SOURCE_CHAINS,
  TOKEN_MESSENGER,
  ZERO_BYTES32,
  fetchAttestation,
  fetchFeeBps,
  maxFeeFor,
  messageTransmitterAbi,
  toBytes32,
  tokenMessengerAbi,
  type SourceChain,
  type Speed,
} from "@/lib/cctp";
import { fmtUsdc } from "@/lib/format";
import { wagmiConfig } from "@/lib/wagmi";

type Stage = "idle" | "approving" | "burning" | "attesting" | "minting" | "done";

const STEPS: { key: Stage; label: string }[] = [
  { key: "approving", label: "approve" },
  { key: "burning", label: "burn on source" },
  { key: "attesting", label: "circle attestation" },
  { key: "minting", label: "mint on arc" },
];

/** A 1.3 bps fee on a small transfer rounds to $0.00 at two decimals, which
 *  reads as "free" rather than "small" — show the cents that actually move. */
function fmtUsdcExact(v: bigint) {
  const n = Number(v) / 1e6;
  return n !== 0 && Math.abs(n) < 0.01
    ? `$${n.toFixed(6).replace(/0+$/, "")}`
    : `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function CctpTransfer() {
  const { address, isConnected, chainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();

  const [source, setSource] = useState<SourceChain>(SOURCE_CHAINS[0]);
  const [amount, setAmount] = useState("10");
  const [speed, setSpeed] = useState<Speed>("fast");
  const [feeBps, setFeeBps] = useState<number | null>(null);

  const [stage, setStage] = useState<Stage>("idle");
  const [burnTx, setBurnTx] = useState<`0x${string}` | null>(null);
  const [mintTx, setMintTx] = useState<`0x${string}` | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [waited, setWaited] = useState(0);
  const [sourceBalance, setSourceBalance] = useState<bigint | null>(null);

  const amountUsdc = BigInt(Math.round((Number(amount) || 0) * 1e6));
  const busy = stage !== "idle" && stage !== "done";

  // ------------------------------------------------------------ quotes

  useEffect(() => {
    let alive = true;
    setFeeBps(null);
    fetchFeeBps(source.domain, speed)
      .then((bps) => alive && setFeeBps(bps))
      .catch(() => alive && setFeeBps(null));
    return () => {
      alive = false;
    };
  }, [source, speed]);

  useEffect(() => {
    let alive = true;
    if (!address) return;
    readContract(wagmiConfig, {
      abi: erc20Abi,
      address: source.usdc,
      functionName: "balanceOf",
      args: [address],
      chainId: source.chainId,
    })
      .then((b) => alive && setSourceBalance(b as bigint))
      .catch(() => alive && setSourceBalance(null));
    return () => {
      alive = false;
    };
  }, [address, source, stage]);

  const fee = feeBps !== null ? maxFeeFor(amountUsdc, feeBps) : null;
  const received = fee !== null ? amountUsdc - fee : null;

  // ------------------------------------------------------------ the transfer

  const run = useCallback(async () => {
    if (!address || amountUsdc <= 0n || feeBps === null) return;
    setError(null);
    setBurnTx(null);
    setMintTx(null);
    const maxFee = maxFeeFor(amountUsdc, feeBps);

    try {
      // 1 — approve the token messenger on the source chain
      setStage("approving");
      if (chainId !== source.chainId) await switchChainAsync({ chainId: source.chainId });
      const allowance = (await readContract(wagmiConfig, {
        abi: erc20Abi,
        address: source.usdc,
        functionName: "allowance",
        args: [address, TOKEN_MESSENGER],
        chainId: source.chainId,
      })) as bigint;
      if (allowance < amountUsdc) {
        const hash = await writeContractAsync({
          abi: erc20Abi,
          address: source.usdc,
          functionName: "approve",
          args: [TOKEN_MESSENGER, amountUsdc],
          chainId: source.chainId,
        });
        await waitForTransactionReceipt(wagmiConfig, { hash, chainId: source.chainId });
      }

      // 2 — burn it, addressed to this same wallet on Arc
      setStage("burning");
      const hash = await writeContractAsync({
        abi: tokenMessengerAbi,
        address: TOKEN_MESSENGER,
        functionName: "depositForBurn",
        args: [
          amountUsdc,
          ARC_DOMAIN,
          toBytes32(address),
          source.usdc,
          ZERO_BYTES32, // any caller may deliver it
          maxFee,
          FINALITY[speed],
        ],
        chainId: source.chainId,
      });
      setBurnTx(hash);
      await waitForTransactionReceipt(wagmiConfig, { hash, chainId: source.chainId });

      // 3 — wait for Circle to sign the burn
      setStage("attesting");
      setWaited(0);
      let attestation = null;
      for (let i = 0; i < 240 && !attestation; i++) {
        await new Promise((r) => setTimeout(r, 5_000));
        setWaited((w) => w + 5);
        attestation = await fetchAttestation(source.domain, hash);
      }
      if (!attestation) throw new Error("attestation timed out — retry the mint later");

      // 4 — redeem it on Arc
      setStage("minting");
      await switchChainAsync({ chainId: arcTestnet.id });
      const mint = await writeContractAsync({
        abi: messageTransmitterAbi,
        address: MESSAGE_TRANSMITTER,
        functionName: "receiveMessage",
        args: [attestation.message, attestation.attestation],
        chainId: arcTestnet.id,
      });
      setMintTx(mint);
      await waitForTransactionReceipt(wagmiConfig, { hash: mint, chainId: arcTestnet.id });
      setStage("done");
    } catch (e) {
      setError(e instanceof Error ? e.message.split("\n")[0] : "transfer failed");
      setStage("idle");
    }
  }, [address, amountUsdc, feeBps, speed, source, chainId, switchChainAsync, writeContractAsync]);

  const stageIndex = STEPS.findIndex((s) => s.key === stage);

  return (
    <div className="space-y-6">
      <p className="max-w-2xl text-steel-400">
        cctp burns your usdc on the source chain and mints the same native usdc on arc — one for
        one, no wrapper and no bridge token. use this to move a specific amount, once.
      </p>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="panel divide-y divide-[rgba(148,163,184,0.14)]">
          <div className="p-5">
            <span className="label">from</span>
            <div className="mt-1 grid gap-1.5 sm:grid-cols-3">
              {SOURCE_CHAINS.map((c) => (
                <button
                  key={c.chainId}
                  disabled={busy}
                  onClick={() => setSource(c)}
                  className={`rounded-md border px-3 py-2.5 text-[12px] transition disabled:opacity-40 ${
                    source.chainId === c.chainId
                      ? "border-arc-500/60 bg-arc-500/10 text-char"
                      : "border-hairline text-steel-400 hover:text-steel-300"
                  }`}
                >
                  {c.name}
                  <div className="micro mt-0.5">domain {c.domain}</div>
                </button>
              ))}
            </div>
            {sourceBalance !== null && (
              <p className="num mt-2 text-[11px] text-steel-500">
                you hold {fmtUsdc(sourceBalance)} on {source.name.toLowerCase()}
              </p>
            )}
          </div>

          <div className="grid gap-5 p-5 sm:grid-cols-2">
            <div>
              <span className="label">amount · usdc</span>
              <input
                className="field"
                type="number"
                min="0.01"
                step="1"
                value={amount}
                disabled={busy}
                onChange={(e) => setAmount(e.target.value)}
              />
              {sourceBalance !== null && sourceBalance > 0n && (
                <button
                  disabled={busy}
                  onClick={() => setAmount(String(Number(sourceBalance) / 1e6))}
                  className="mt-2 rounded border border-arc-500/40 px-2 py-1 text-[11px] text-arc-300 transition hover:border-arc-500 hover:text-char"
                >
                  max · {Number(sourceBalance) / 1e6}
                </button>
              )}
            </div>
            <div>
              <span className="label">speed</span>
              <div className="seg mt-1">
                <button data-active={speed === "fast"} disabled={busy} onClick={() => setSpeed("fast")}>
                  fast
                </button>
                <button
                  data-active={speed === "standard"}
                  disabled={busy}
                  onClick={() => setSpeed("standard")}
                >
                  standard
                </button>
              </div>
              <p className="mt-2 text-[11px] text-steel-400">
                {speed === "fast"
                  ? "seconds, for a small fee to circle."
                  : "free, but waits for source-chain finality."}
              </p>
            </div>
          </div>

          <div className="p-5">
            <div className="panel-inset divide-y divide-[rgba(20,23,30,0.12)] text-[12px]">
              <Row k="you send" v={fmtUsdc(amountUsdc)} />
              <Row
                k="cctp fee"
                v={fee === null ? "—" : `${fmtUsdcExact(fee)} · ${feeBps} bps`}
              />
              <Row
                k="you receive on arc"
                v={received === null ? "—" : fmtUsdcExact(received)}
              />
            </div>
          </div>
        </div>

        {/* ------------------------------------------------------ progress */}
        <div className="panel h-fit p-5">
          <div className="micro-amber mb-3">{"~/transfer"}</div>

          {!isConnected ? (
            <p className="text-steel-400">connect your wallet to move usdc.</p>
          ) : (
            <>
              <ol className="mb-4 space-y-2 text-[12px]">
                {STEPS.map((s, i) => {
                  const state =
                    stage === "done" || (stageIndex > i && stageIndex !== -1)
                      ? "done"
                      : stage === s.key
                        ? "active"
                        : "todo";
                  return (
                    <li key={s.key} className="flex items-center gap-2">
                      <span
                        className={`num inline-flex h-5 w-5 items-center justify-center rounded-full text-[10px] ${
                          state === "done"
                            ? "bg-arc-500/20 text-arc-300"
                            : state === "active"
                              ? "bg-amber/20 text-amber"
                              : "bg-ink-850 text-steel-500"
                        }`}
                      >
                        {state === "done" ? "✓" : i + 1}
                      </span>
                      <span className={state === "todo" ? "text-steel-500" : "text-steel-300"}>
                        {s.label}
                        {s.key === "attesting" && stage === "attesting" && (
                          <span className="num text-steel-500"> · {waited}s</span>
                        )}
                      </span>
                    </li>
                  );
                })}
              </ol>

              {error && (
                <div className="panel-inset mb-3 border-danger/40 p-3 text-[11px] leading-relaxed text-danger">
                  {error}
                </div>
              )}

              {stage === "done" ? (
                <div className="space-y-2">
                  <div className="panel-inset border-arc-500/40 p-3 text-[12px] text-arc-300">
                    usdc minted on arc. you can open a position now.
                  </div>
                  <a className="btn-primary btn-lg block w-full text-center" href="/trade">
                    go to trade
                  </a>
                </div>
              ) : (
                <button
                  className="btn-primary btn-lg w-full"
                  disabled={busy || amountUsdc <= 0n || feeBps === null}
                  onClick={run}
                >
                  {busy ? `${stage}…` : "bring it to arc"}
                </button>
              )}

              <div className="mt-3 space-y-1 text-[11px]">
                {burnTx && (
                  <a
                    className="link block"
                    target="_blank"
                    rel="noreferrer"
                    href={`${source.explorer}/tx/${burnTx}`}
                  >
                    burn tx on {source.name.toLowerCase()} ↗
                  </a>
                )}
                {mintTx && (
                  <a
                    className="link block"
                    target="_blank"
                    rel="noreferrer"
                    href={`${EXPLORER_URL}/tx/${mintTx}`}
                  >
                    mint tx on arc ↗
                  </a>
                )}
              </div>

              <p className="mt-4 text-[11px] leading-relaxed text-steel-500">
                the burn is addressed to your own wallet on arc, and anyone may deliver the
                attestation — the funds can only ever land at your address.
              </p>
            </>
          )}
        </div>
      </div>

      <p className="micro">
        usdc on arc · {USDC_ADDRESS} — the same asset that pays for gas
      </p>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-center justify-between px-3 py-2">
      <span className="text-steel-400">{k}</span>
      <span className="num text-char">{v}</span>
    </div>
  );
}
