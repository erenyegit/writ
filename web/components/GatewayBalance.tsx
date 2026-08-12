"use client";

import { useCallback, useEffect, useState } from "react";
import { erc20Abi } from "viem";
import { useAccount, useSignTypedData, useSwitchChain, useWriteContract } from "wagmi";
import { readContract, waitForTransactionReceipt } from "wagmi/actions";

import { EXPLORER_URL } from "@/lib/addresses";
import { arcTestnet } from "@/lib/chain";
import { SOURCE_CHAINS, type SourceChain } from "@/lib/cctp";
import { fmtUsdc } from "@/lib/format";
import {
  GATEWAY_MINTER,
  GATEWAY_WALLET,
  buildBurnIntent,
  burnIntentTypedData,
  fetchBalances,
  gatewayFee,
  gatewayMinterAbi,
  gatewayWalletAbi,
  requestAttestation,
  type DomainBalance,
} from "@/lib/gateway";
import { wagmiConfig } from "@/lib/wagmi";

type Stage = "idle" | "depositing" | "signing" | "attesting" | "minting" | "done";

export function GatewayBalance() {
  const { address, isConnected, chainId } = useAccount();
  const { switchChainAsync } = useSwitchChain();
  const { writeContractAsync } = useWriteContract();
  const { signTypedDataAsync } = useSignTypedData();

  const [source, setSource] = useState<SourceChain>(SOURCE_CHAINS[0]);
  const [balances, setBalances] = useState<DomainBalance[] | null>(null);
  const [depositAmount, setDepositAmount] = useState("10");
  const [spendAmount, setSpendAmount] = useState("5");
  const [stage, setStage] = useState<Stage>("idle");
  const [mintTx, setMintTx] = useState<`0x${string}` | null>(null);
  const [error, setError] = useState<string | null>(null);

  const busy = stage !== "idle" && stage !== "done";
  const depositUsdc = BigInt(Math.round((Number(depositAmount) || 0) * 1e6));
  const spendUsdc = BigInt(Math.round((Number(spendAmount) || 0) * 1e6));

  const refreshBalances = useCallback(() => {
    if (!address) return;
    fetchBalances(
      address,
      SOURCE_CHAINS.map((c) => c.domain),
    )
      .then(setBalances)
      .catch(() => setBalances(null));
  }, [address]);

  useEffect(() => {
    refreshBalances();
    const t = setInterval(refreshBalances, 20_000);
    return () => clearInterval(t);
  }, [refreshBalances]);

  const available = (balances ?? []).reduce((a, b) => a + BigInt(b.balance || "0"), 0n);
  const pending = (balances ?? []).reduce((a, b) => a + BigInt(b.pendingBatch || "0"), 0n);
  const fee = gatewayFee(source.domain, spendUsdc);

  // ------------------------------------------------------------ deposit

  const onDeposit = async () => {
    if (!address || depositUsdc <= 0n) return;
    setError(null);
    try {
      setStage("depositing");
      if (chainId !== source.chainId) await switchChainAsync({ chainId: source.chainId });
      const allowance = (await readContract(wagmiConfig, {
        abi: erc20Abi,
        address: source.usdc,
        functionName: "allowance",
        args: [address, GATEWAY_WALLET],
        chainId: source.chainId,
      })) as bigint;
      if (allowance < depositUsdc) {
        const approveHash = await writeContractAsync({
          abi: erc20Abi,
          address: source.usdc,
          functionName: "approve",
          args: [GATEWAY_WALLET, depositUsdc],
          chainId: source.chainId,
        });
        await waitForTransactionReceipt(wagmiConfig, {
          hash: approveHash,
          chainId: source.chainId,
        });
      }
      const hash = await writeContractAsync({
        abi: gatewayWalletAbi,
        address: GATEWAY_WALLET,
        functionName: "deposit",
        args: [source.usdc, depositUsdc],
        chainId: source.chainId,
      });
      await waitForTransactionReceipt(wagmiConfig, { hash, chainId: source.chainId });
      setStage("idle");
      refreshBalances();
    } catch (e) {
      setError(e instanceof Error ? e.message.split("\n")[0] : "deposit failed");
      setStage("idle");
    }
  };

  // ------------------------------------------------------------ spend on arc

  const onSpend = async () => {
    if (!address || spendUsdc <= 0n) return;
    setError(null);
    setMintTx(null);
    try {
      // The burn intent is signed, not sent — no source-chain transaction here.
      setStage("signing");
      const intent = buildBurnIntent({
        sourceDomain: source.domain,
        sourceUsdc: source.usdc,
        depositor: address,
        value: spendUsdc,
        maxFee: fee.total,
      });
      const typed = burnIntentTypedData(intent);
      const signature = await signTypedDataAsync({
        domain: typed.domain,
        types: typed.types,
        primaryType: typed.primaryType,
        message: typed.message as never,
      });

      setStage("attesting");
      const att = await requestAttestation(intent, signature);

      setStage("minting");
      if (chainId !== arcTestnet.id) await switchChainAsync({ chainId: arcTestnet.id });
      const hash = await writeContractAsync({
        abi: gatewayMinterAbi,
        address: GATEWAY_MINTER,
        functionName: "gatewayMint",
        args: [att.attestation, att.signature],
        chainId: arcTestnet.id,
      });
      setMintTx(hash);
      await waitForTransactionReceipt(wagmiConfig, { hash, chainId: arcTestnet.id });
      setStage("done");
      refreshBalances();
    } catch (e) {
      setError(e instanceof Error ? e.message.split("\n")[0] : "transfer failed");
      setStage("idle");
    }
  };

  return (
    <div className="space-y-6">
      <p className="max-w-2xl text-steel-400">
        deposit once into the gateway wallet on any supported chain, then mint onto arc whenever you
        need it — one signature, no second bridge wait. useful because a desk quote only lives for
        60 seconds.
      </p>

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div className="panel divide-y divide-[rgba(148,163,184,0.14)]">
          <div className="p-5">
            <span className="label">your gateway balance</span>
            <div className="num display mt-1 text-2xl">
              {balances === null ? "—" : fmtUsdc(available)}
            </div>
            {pending > 0n && (
              <p className="micro mt-1 text-amber">
                {fmtUsdc(pending)} still waiting on source-chain finality
              </p>
            )}
            <div className="mt-3 grid gap-1.5 sm:grid-cols-3">
              {SOURCE_CHAINS.map((c) => {
                const row = balances?.find((b) => b.domain === c.domain);
                return (
                  <div key={c.chainId} className="rounded-md border border-hairline px-3 py-2">
                    <div className="micro">{c.name}</div>
                    <div className="num text-[13px] text-char">
                      {row ? fmtUsdc(BigInt(row.balance || "0")) : "—"}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="p-5">
            <span className="label">deposit into gateway</span>
            <div className="mt-1 grid gap-1.5 sm:grid-cols-3">
              {SOURCE_CHAINS.map((c) => (
                <button
                  key={c.chainId}
                  disabled={busy}
                  onClick={() => setSource(c)}
                  className={`rounded-md border px-3 py-2 text-[12px] transition disabled:opacity-40 ${
                    source.chainId === c.chainId
                      ? "border-arc-500/60 bg-arc-500/10 text-char"
                      : "border-hairline text-steel-400 hover:text-steel-300"
                  }`}
                >
                  {c.name}
                </button>
              ))}
            </div>
            <div className="mt-3 flex items-end gap-2">
              <div className="flex-1">
                <input
                  className="field"
                  type="number"
                  min="0.01"
                  step="1"
                  value={depositAmount}
                  disabled={busy}
                  onChange={(e) => setDepositAmount(e.target.value)}
                />
              </div>
              <button
                className="btn-ghost"
                disabled={busy || !isConnected || depositUsdc <= 0n}
                onClick={onDeposit}
              >
                {stage === "depositing" ? "depositing…" : "deposit"}
              </button>
            </div>
            <p className="mt-2 text-[11px] text-steel-400">
              deposits become spendable once the source chain finalizes them.
            </p>
          </div>
        </div>

        {/* ---------------------------------------------------- spend on arc */}
        <div className="panel h-fit p-5">
          <div className="micro-amber mb-3">{"~/mint on arc"}</div>

          {!isConnected ? (
            <p className="text-steel-400">connect your wallet to use a gateway balance.</p>
          ) : (
            <>
              <span className="label">amount · usdc</span>
              <input
                className="field"
                type="number"
                min="0.01"
                step="1"
                value={spendAmount}
                disabled={busy}
                onChange={(e) => setSpendAmount(e.target.value)}
              />

              <div className="panel-inset mt-3 divide-y divide-[rgba(20,23,30,0.12)] text-[12px]">
                <Row k="transfer fee · 0.5 bps" v={fmtUsdc(fee.transfer)} />
                <Row k={`gas fee · ${source.name.toLowerCase()}`} v={fmtUsdc(fee.gas)} />
                <Row k="max fee signed" v={fmtUsdc(fee.total)} />
              </div>

              {error && (
                <div className="panel-inset mt-3 border-danger/40 p-3 text-[11px] leading-relaxed text-danger">
                  {error}
                </div>
              )}

              {stage === "done" ? (
                <div className="mt-3 space-y-2">
                  <div className="panel-inset border-arc-500/40 p-3 text-[12px] text-arc-300">
                    minted on arc from your gateway balance.
                  </div>
                  <a className="btn-primary btn-lg block w-full text-center" href="/trade">
                    go to trade
                  </a>
                </div>
              ) : (
                <button
                  className="btn-primary btn-lg mt-3 w-full"
                  disabled={busy || spendUsdc <= 0n || spendUsdc > available}
                  onClick={onSpend}
                >
                  {stage === "signing"
                    ? "sign the intent…"
                    : stage === "attesting"
                      ? "attesting…"
                      : stage === "minting"
                        ? "minting…"
                        : spendUsdc > available
                          ? "not enough gateway balance"
                          : "mint on arc"}
                </button>
              )}

              {mintTx && (
                <a
                  className="link mt-3 block text-[11px]"
                  target="_blank"
                  rel="noreferrer"
                  href={`${EXPLORER_URL}/tx/${mintTx}`}
                >
                  mint tx on arc ↗
                </a>
              )}

              <p className="mt-4 text-[11px] leading-relaxed text-steel-500">
                the intent names your own address as recipient and leaves the caller open, so anyone
                may deliver the mint but only you can receive it.
              </p>
            </>
          )}
        </div>
      </div>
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
