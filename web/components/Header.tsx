"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAccount, useConnect, useDisconnect, useSwitchChain } from "wagmi";

import { arcTestnet } from "@/lib/chain";
import { shortAddr } from "@/lib/format";

const nav = [
  { href: "/", label: "Overview" },
  { href: "/trade", label: "Trade" },
  { href: "/positions", label: "Positions" },
];

export function Header() {
  const pathname = usePathname();
  const { address, chainId, isConnected } = useAccount();
  const { connect, connectors, isPending } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();

  const wrongChain = isConnected && chainId !== arcTestnet.id;

  return (
    <header className="sticky top-0 z-20 border-b border-ink-700/60 bg-ink-950/90 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-4">
        <div className="flex items-center gap-8">
          <Link href="/" className="text-lg font-bold tracking-tight text-white">
            arca<span className="text-mint-400">num</span>
          </Link>
          <nav className="hidden gap-1 sm:flex">
            {nav.map((n) => (
              <Link
                key={n.href}
                href={n.href}
                className={`rounded-lg px-3 py-1.5 text-sm transition ${
                  pathname === n.href
                    ? "bg-ink-800 text-mint-300"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {n.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <span className="chip hidden md:inline-flex">Arc Testnet</span>
          {!isConnected ? (
            <button
              className="btn-primary"
              disabled={isPending}
              onClick={() => connect({ connector: connectors[0] })}
            >
              {isPending ? "Connecting…" : "Connect wallet"}
            </button>
          ) : wrongChain ? (
            <button className="btn-primary" onClick={() => switchChain({ chainId: arcTestnet.id })}>
              Switch to Arc
            </button>
          ) : (
            <button className="btn-ghost font-mono text-xs" onClick={() => disconnect()}>
              {shortAddr(address!)}
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
