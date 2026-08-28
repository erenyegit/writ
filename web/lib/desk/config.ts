/** Server-side desk configuration (route handlers only — never import client-side). */

const DEV_QUOTER_KEY =
  // Well-known anvil dev key #0 — NEVER use outside local development.
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80";

export const deskConfig = {
  chainId: Number(process.env.CHAIN_ID ?? 5042002),
  coreAddress: (process.env.CORE_ADDRESS ??
    process.env.NEXT_PUBLIC_CORE_ADDRESS ??
    "0x0000000000000000000000000000000000000001") as `0x${string}`,
  quoterPrivateKey: (process.env.QUOTER_PRIVATE_KEY ?? DEV_QUOTER_KEY) as `0x${string}`,
  btcFeedId:
    process.env.BTC_USD_FEED_ID ??
    "0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43",
  /**
   * Pyth moved Hermes behind an API key on 26 August 2026 and the old public
   * host now answers 401. Routes and response shapes are unchanged, so this is
   * a base-url swap plus a bearer token.
   */
  hermesUrl: process.env.HERMES_URL ?? "https://pyth.dourolabs.app/hermes",
  pythApiKey: process.env.PYTH_API_KEY ?? "",
  /** Annualized implied volatility used for quoting (MVP: static, env-tunable). */
  iv: Number(process.env.IV_DEFAULT ?? 0.55),
  /** Desk buys below fair value by this fraction (desk edge). */
  spread: Number(process.env.DESK_SPREAD ?? 0.1),
  riskFreeRate: Number(process.env.RISK_FREE ?? 0),
  /** Quotes are valid for this many seconds after issuance. */
  quoteTtlSec: Number(process.env.QUOTE_TTL_SEC ?? 60),
};

/** Auth for Hermes. Server-side only: a key the browser can read is public. */
export function hermesHeaders(): Record<string, string> {
  const key = deskConfig.pythApiKey;
  return key ? { Authorization: `Bearer ${key}` } : {};
}
