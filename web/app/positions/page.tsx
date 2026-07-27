"use client";

import { useMemo, useState } from "react";
import { encodeAbiParameters } from "viem";
import { readContract } from "wagmi/actions";
import {
  useAccount,
  useReadContract,
  useReadContracts,
  useWriteContract,
} from "wagmi";

import { coreAbi, pythAbi, type OnchainPosition } from "@/lib/abi";
import { CORE_ADDRESS, EXPLORER_URL, PYTH_ADDRESS, isConfigured } from "@/lib/addresses";
import { fmtPrice8, fmtQty8, fmtTs, fmtUsdc } from "@/lib/format";
import { fetchSettlementUpdate } from "@/lib/hermes";
import { wagmiConfig } from "@/lib/wagmi";

export default function PositionsPage() {
  const { address, isConnected } = useAccount();

  const { data: ids, refetch: refetchIds } = useReadContract({
    abi: coreAbi,
    address: CORE_ADDRESS,
    functionName: "getWriterPositionIds",
    args: address ? [address] : undefined,
    query: { enabled: !!address && isConfigured(), refetchInterval: 15_000 },
  });

  const { data: positions, refetch: refetchPositions } = useReadContracts({
    contracts: (ids ?? []).map((id) => ({
      abi: coreAbi,
      address: CORE_ADDRESS,
      functionName: "getPosition",
      args: [id],
    })),
    query: { enabled: !!ids && ids.length > 0, refetchInterval: 15_000 },
  });

  const rows = useMemo(() => {
    if (!ids || !positions) return [];
    return ids
      .map((id, i) => ({ id, pos: positions[i]?.result as OnchainPosition | undefined }))
      .filter((r): r is { id: bigint; pos: OnchainPosition } => !!r.pos);
  }, [ids, positions]);

  return (
    <div className="space-y-6 pt-10">
      <h1 className="text-2xl font-bold text-white">Your positions</h1>

      {!isConnected ? (
        <p className="text-sm text-slate-400">Connect your wallet to see positions.</p>
      ) : !isConfigured() ? (
        <p className="text-sm text-amber-300">Contracts not configured yet.</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-slate-400">No positions yet — write your first option on the Trade page.</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {rows.map(({ id, pos }) => (
            <PositionCard
              key={id.toString()}
              id={id}
              pos={pos}
              onSettled={() => {
                refetchIds();
                refetchPositions();
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function PositionCard({
  id,
  pos,
  onSettled,
}: {
  id: bigint;
  pos: OnchainPosition;
  onSettled: () => void;
}) {
  const [settling, setSettling] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [settleTx, setSettleTx] = useState<`0x${string}` | null>(null);
  const { writeContractAsync } = useWriteContract();

  const now = Math.floor(Date.now() / 1000);
  const expired = now >= Number(pos.expiry);
  const open = pos.state === 1;
  const settled = pos.state === 2;
  const refund = settled ? pos.collateral - pos.payout : 0n;

  const onSettle = async () => {
    setSettling(true);
    setError(null);
    try {
      // 1. Archived Pyth update for the first tick at/after expiry (Hermes benchmarks).
      const updates = await fetchSettlementUpdate(Number(pos.expiry));
      // 2. Exact update fee (paid in Arc's native USDC).
      const fee = await readContract(wagmiConfig, {
        abi: pythAbi,
        address: PYTH_ADDRESS,
        functionName: "getUpdateFee",
        args: [updates],
      });
      // 3. Settle.
      const oracleData = encodeAbiParameters([{ type: "bytes[]" }], [updates]);
      const hash = await writeContractAsync({
        abi: coreAbi,
        address: CORE_ADDRESS,
        functionName: "settle",
        args: [id, oracleData],
        value: fee,
      });
      setSettleTx(hash);
      onSettled();
    } catch (e) {
      setError(e instanceof Error ? e.message.split("\n")[0] : "settle failed");
    } finally {
      setSettling(false);
    }
  };

  return (
    <div className="card space-y-3 p-5 text-sm">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span
            className={`rounded-md px-2 py-0.5 text-xs font-bold ${
              pos.isPut ? "bg-rose-500/15 text-rose-300" : "bg-sky-500/15 text-sky-300"
            }`}
          >
            {pos.isPut ? "PUT" : "CALL"}
          </span>
          <span className="font-semibold text-white">
            {fmtPrice8(pos.strike)}
            {!pos.isPut && <span className="text-slate-400"> → {fmtPrice8(pos.cap)}</span>}
          </span>
          <span className="text-slate-400">· {fmtQty8(pos.qty)}</span>
        </div>
        <span
          className={`text-xs font-medium ${
            settled ? "text-slate-400" : expired ? "text-amber-300" : "text-mint-300"
          }`}
        >
          {settled ? "Settled" : expired ? "Awaiting settlement" : "Open"}
        </span>
      </div>

      <div className="grid grid-cols-2 gap-x-6 gap-y-1.5 text-xs">
        <Cell k="Expiry" v={fmtTs(pos.expiry)} />
        <Cell k="Premium received" v={fmtUsdc(pos.premium)} />
        <Cell k="Collateral" v={fmtUsdc(pos.collateral)} />
        {settled ? (
          <>
            <Cell k="Settlement price" v={fmtPrice8(pos.settlementPrice)} />
            <Cell k="Desk payout" v={fmtUsdc(pos.payout)} />
            <Cell k="Returned to you" v={fmtUsdc(refund)} />
          </>
        ) : (
          <Cell k="Position ID" v={`#${id.toString()}`} />
        )}
      </div>

      {open && expired && (
        <button className="btn-primary w-full" disabled={settling} onClick={onSettle}>
          {settling ? "Settling…" : "Settle at expiry price"}
        </button>
      )}
      {error && <p className="break-all text-xs text-rose-300">{error}</p>}
      {settleTx && (
        <a
          className="block text-xs text-mint-400 underline"
          href={`${EXPLORER_URL}/tx/${settleTx}`}
          target="_blank"
          rel="noreferrer"
        >
          Settlement tx on Arcscan
        </a>
      )}
    </div>
  );
}

function Cell({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between border-b border-ink-700/40 py-1">
      <span className="text-slate-500">{k}</span>
      <span className="text-slate-200">{v}</span>
    </div>
  );
}
