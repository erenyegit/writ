/**
 * Circle CCTP V2 — bring USDC to Arc from another chain.
 *
 * Writ can only take a position in USDC that already sits on Arc, which is the
 * first thing that stops someone who holds USDC elsewhere. CCTP burns it on the
 * source chain and mints the same USDC natively on Arc: no wrapper, no bridge
 * token, one-for-one.
 *
 * The flow is approve -> depositForBurn -> wait for Circle's attestation ->
 * receiveMessage on Arc.
 */

/** CCTP domain ids are Circle's own numbering, unrelated to EVM chain ids. */
export const ARC_DOMAIN = 26;

/** Narrowed to the ids wagmi is configured with, so calls typecheck. */
export type SourceChainId = 84532 | 11155111 | 43113;

export interface SourceChain {
  chainId: SourceChainId;
  domain: number;
  name: string;
  usdc: `0x${string}`;
  rpcUrl: string;
  explorer: string;
}

export const SOURCE_CHAINS: SourceChain[] = [
  {
    chainId: 84532,
    domain: 6,
    name: "Base Sepolia",
    usdc: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
    rpcUrl: "https://sepolia.base.org",
    explorer: "https://sepolia.basescan.org",
  },
  {
    chainId: 11155111,
    domain: 0,
    name: "Ethereum Sepolia",
    usdc: "0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238",
    rpcUrl: "https://ethereum-sepolia-rpc.publicnode.com",
    explorer: "https://sepolia.etherscan.io",
  },
  {
    chainId: 43113,
    domain: 1,
    name: "Avalanche Fuji",
    usdc: "0x5425890298aed601595a70AB815c96711a31Bc65",
    rpcUrl: "https://api.avax-test.network/ext/bc/C/rpc",
    explorer: "https://testnet.snowtrace.io",
  },
];

/** CCTP V2 deploys at the same addresses on every supported chain. */
export const TOKEN_MESSENGER = "0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA" as const;
export const MESSAGE_TRANSMITTER = "0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275" as const;

/**
 * Finality thresholds. Fast pays a small fee to Circle's allowance pool and
 * clears in seconds; standard waits for source-chain finality and is free.
 */
export const FINALITY = { fast: 1000, standard: 2000 } as const;
export type Speed = keyof typeof FINALITY;

export const tokenMessengerAbi = [
  {
    type: "function",
    name: "depositForBurn",
    stateMutability: "nonpayable",
    inputs: [
      { name: "amount", type: "uint256" },
      { name: "destinationDomain", type: "uint32" },
      { name: "mintRecipient", type: "bytes32" },
      { name: "burnToken", type: "address" },
      { name: "destinationCaller", type: "bytes32" },
      { name: "maxFee", type: "uint256" },
      { name: "minFinalityThreshold", type: "uint32" },
    ],
    outputs: [],
  },
] as const;

export const messageTransmitterAbi = [
  {
    type: "function",
    name: "receiveMessage",
    stateMutability: "nonpayable",
    inputs: [
      { name: "message", type: "bytes" },
      { name: "attestation", type: "bytes" },
    ],
    outputs: [{ name: "success", type: "bool" }],
  },
] as const;

/** Left-pad an address into the bytes32 CCTP uses for cross-VM recipients. */
export const toBytes32 = (addr: `0x${string}`) =>
  `0x${addr.slice(2).toLowerCase().padStart(64, "0")}` as `0x${string}`;

export const ZERO_BYTES32 =
  "0x0000000000000000000000000000000000000000000000000000000000000000" as const;

const IRIS = "https://iris-api-sandbox.circle.com";

/**
 * Fee for a burn, in basis points of the amount, per finality threshold.
 * Standard is 0 bps today, but read it rather than assume it.
 */
export async function fetchFeeBps(srcDomain: number, speed: Speed): Promise<number> {
  const res = await fetch(`${IRIS}/v2/burn/USDC/fees/${srcDomain}/${ARC_DOMAIN}`);
  if (!res.ok) throw new Error(`fee lookup failed: ${res.status}`);
  const rows = (await res.json()) as { finalityThreshold: number; minimumFee: number }[];
  const row = rows.find((r) => r.finalityThreshold === FINALITY[speed]);
  if (!row) throw new Error(`${speed} transfers are not available on this route`);
  return row.minimumFee;
}

/** maxFee is an absolute USDC amount, so convert the quoted bps against the size. */
export const maxFeeFor = (amount: bigint, feeBps: number) =>
  (amount * BigInt(Math.ceil(feeBps * 100))) / 1_000_000n;

export interface Attestation {
  status: string;
  message: `0x${string}`;
  /** Hex signature once signed; the literal "PENDING" until then. */
  attestation: string;
}

/** The attestation, narrowed to the signed form the contract will accept. */
export interface SignedAttestation extends Attestation {
  attestation: `0x${string}`;
}

/**
 * Poll Circle for the attestation over a burn. Returns null while it is still
 * waiting on confirmations, so the caller can keep its own timer and UI.
 */
export async function fetchAttestation(
  srcDomain: number,
  txHash: `0x${string}`,
): Promise<SignedAttestation | null> {
  const res = await fetch(`${IRIS}/v2/messages/${srcDomain}?transactionHash=${txHash}`);
  if (res.status === 404) return null; // not indexed yet
  if (!res.ok) throw new Error(`attestation lookup failed: ${res.status}`);
  const body = (await res.json()) as { messages?: Attestation[] };
  const msg = body.messages?.[0];
  if (!msg || msg.status !== "complete" || !msg.attestation.startsWith("0x")) return null;
  return msg as SignedAttestation;
}
