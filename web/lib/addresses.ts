export const CORE_ADDRESS = (process.env.NEXT_PUBLIC_CORE_ADDRESS ??
  "0x0000000000000000000000000000000000000000") as `0x${string}`;

/** Arc testnet: native USDC's ERC-20 interface (6 decimals). */
export const USDC_ADDRESS = "0x3600000000000000000000000000000000000000" as const;

/** Circle Wrapped Bitcoin on Arc testnet (8 decimals) — covered-call collateral. */
export const CIRBTC_ADDRESS = (process.env.NEXT_PUBLIC_CIRBTC_ADDRESS ??
  "0xf0C4a4CE82A5746AbAAd9425360Ab04fbBA432BF") as `0x${string}`;

export const PYTH_ADDRESS = (process.env.NEXT_PUBLIC_PYTH_ADDRESS ??
  "0x2880aB155794e7179c9eE2e38200202908C17B43") as `0x${string}`;

export const BTC_USD_FEED_ID = (process.env.NEXT_PUBLIC_BTC_USD_FEED_ID ??
  "0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43") as `0x${string}`;

export const EXPLORER_URL = "https://testnet.arcscan.app";

export const isConfigured = () =>
  CORE_ADDRESS !== "0x0000000000000000000000000000000000000000";
