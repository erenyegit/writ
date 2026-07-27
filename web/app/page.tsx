import Link from "next/link";

const features = [
  {
    title: "Premiums up front",
    body: "Sell a cash-secured put or a capped call on BTC. The desk pays your premium in USDC the moment the trade executes — not at expiry.",
  },
  {
    title: "Fully collateralized, never liquidated",
    body: "Every position locks its maximum possible payout at open. No margin calls, no liquidations, no pooled risk with other writers.",
  },
  {
    title: "Oracle-true settlement",
    body: "Expiries settle against Pyth's first published BTC price after the expiry timestamp — when you settle can never change what you get.",
  },
];

const arcPoints = [
  ["Gas in USDC", "Fees are stable and denominated in dollars — no separate gas token."],
  ["Sub-second finality", "Trades and settlements are final on inclusion. No confirmations screen."],
  ["USDC-native settlement", "Collateral, premiums and payouts are all the same asset: USDC."],
  ["Privacy roadmap", "Position sizes move to encrypted amounts as Arc's privacy stack ships."],
] as const;

export default function Home() {
  return (
    <div className="space-y-16 pt-16">
      <section className="space-y-6 text-center">
        <span className="chip mx-auto">Cash-settled BTC options · Arc Testnet</span>
        <h1 className="mx-auto max-w-3xl text-4xl font-bold tracking-tight text-white sm:text-5xl">
          Options yield, settled in <span className="text-mint-400">USDC</span>, on Arc
        </h1>
        <p className="mx-auto max-w-2xl text-slate-400">
          Arcanum is an options desk built for Arc: write covered strategies on BTC, get the
          premium instantly, and let the oracle settle the rest. No liquidations. No gas token.
          No waiting.
        </p>
        <div className="flex justify-center gap-3">
          <Link href="/trade" className="btn-primary">
            Start earning premium
          </Link>
          <Link href="/positions" className="btn-ghost">
            View positions
          </Link>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {features.map((f) => (
          <div key={f.title} className="card p-6">
            <h3 className="mb-2 font-semibold text-white">{f.title}</h3>
            <p className="text-sm leading-relaxed text-slate-400">{f.body}</p>
          </div>
        ))}
      </section>

      <section className="card p-8">
        <h2 className="mb-6 text-xl font-semibold text-white">Why Arc changes the product</h2>
        <div className="grid gap-6 sm:grid-cols-2">
          {arcPoints.map(([title, body]) => (
            <div key={title} className="flex gap-3">
              <div className="mt-1 h-2 w-2 shrink-0 rounded-full bg-mint-400" />
              <div>
                <div className="font-medium text-slate-200">{title}</div>
                <div className="text-sm text-slate-400">{body}</div>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="space-y-4">
        <h2 className="text-xl font-semibold text-white">How it works</h2>
        <ol className="grid gap-4 sm:grid-cols-4">
          {[
            "Pick a side: cash-secured put or capped call on BTC",
            "Get a live Black-Scholes quote from the desk",
            "Lock USDC collateral — premium lands instantly",
            "After expiry, settle against Pyth's price at expiry",
          ].map((step, i) => (
            <li key={step} className="card p-5">
              <div className="mb-2 font-mono text-mint-400">0{i + 1}</div>
              <div className="text-sm text-slate-300">{step}</div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
