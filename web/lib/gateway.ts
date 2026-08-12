/**
 * Circle Gateway — a USDC balance that spends on Arc no matter where it sits.
 *
 * CCTP moves a specific amount once. Gateway inverts that: deposit into the
 * Gateway Wallet on any supported chain, and the combined balance can be minted
 * on Arc on demand, in one signature and without a second bridge wait. For a
 * desk that quotes on a short window, that is the difference between "top up,
 * wait, then trade" and "trade now".
 */

import { toBytes32, ZERO_BYTES32, type SourceChainId } from "./cctp";

export const GATEWAY_WALLET = "0x0077777d7EBA4688BDeF3E311b846F25870A19B9" as const;
export const GATEWAY_MINTER = "0x0022222ABE238Cc2C7Bb1f21003F0a260052475B" as const;

const API = "https://gateway-api-testnet.circle.com";

/** Arc's USDC, the destination token for every Gateway transfer we make. */
export const ARC_USDC = "0x3600000000000000000000000000000000000000" as const;
export const ARC_DOMAIN = 26;

export const gatewayWalletAbi = [
  {
    type: "function",
    name: "deposit",
    stateMutability: "nonpayable",
    inputs: [
      { name: "token", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
] as const;

export const gatewayMinterAbi = [
  {
    type: "function",
    name: "gatewayMint",
    stateMutability: "nonpayable",
    inputs: [
      { name: "attestation", type: "bytes" },
      { name: "signature", type: "bytes" },
    ],
    outputs: [],
  },
] as const;

// ------------------------------------------------------------------ balances

export interface DomainBalance {
  domain: number;
  balance: string;
  pendingBatch: string;
}

/**
 * Spendable Gateway balance per source domain. `pendingBatch` is deposited but
 * not yet final, so it is shown separately rather than added in.
 */
export async function fetchBalances(
  depositor: `0x${string}`,
  domains: number[],
): Promise<DomainBalance[]> {
  const res = await fetch(`${API}/v1/balances`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      token: "USDC",
      sources: domains.map((domain) => ({ domain, depositor })),
    }),
  });
  if (!res.ok) throw new Error(`gateway balances: ${res.status}`);
  const body = (await res.json()) as { balances?: DomainBalance[] };
  return body.balances ?? [];
}

// -------------------------------------------------------------- burn intent

/** EIP-712 domain — note it carries no chainId or verifyingContract. */
const domain = { name: "GatewayWallet", version: "1" } as const;

const types = {
  TransferSpec: [
    { name: "version", type: "uint32" },
    { name: "sourceDomain", type: "uint32" },
    { name: "destinationDomain", type: "uint32" },
    { name: "sourceContract", type: "bytes32" },
    { name: "destinationContract", type: "bytes32" },
    { name: "sourceToken", type: "bytes32" },
    { name: "destinationToken", type: "bytes32" },
    { name: "sourceDepositor", type: "bytes32" },
    { name: "destinationRecipient", type: "bytes32" },
    { name: "sourceSigner", type: "bytes32" },
    { name: "destinationCaller", type: "bytes32" },
    { name: "value", type: "uint256" },
    { name: "salt", type: "bytes32" },
    { name: "hookData", type: "bytes" },
  ],
  BurnIntent: [
    { name: "maxBlockHeight", type: "uint256" },
    { name: "maxFee", type: "uint256" },
    { name: "spec", type: "TransferSpec" },
  ],
} as const;

const MAX_UINT256 = (2n ** 256n - 1n).toString();

function randomSalt(): `0x${string}` {
  const b = new Uint8Array(32);
  crypto.getRandomValues(b);
  return `0x${[...b].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}

export interface BurnIntentInput {
  sourceDomain: number;
  sourceUsdc: `0x${string}`;
  depositor: `0x${string}`;
  /** USDC, 1e6. */
  value: bigint;
  maxFee: bigint;
}

export function buildBurnIntent(i: BurnIntentInput) {
  return {
    maxBlockHeight: MAX_UINT256,
    maxFee: i.maxFee.toString(),
    spec: {
      version: 1,
      sourceDomain: i.sourceDomain,
      destinationDomain: ARC_DOMAIN,
      sourceContract: toBytes32(GATEWAY_WALLET),
      destinationContract: toBytes32(GATEWAY_MINTER),
      sourceToken: toBytes32(i.sourceUsdc),
      destinationToken: toBytes32(ARC_USDC),
      sourceDepositor: toBytes32(i.depositor),
      destinationRecipient: toBytes32(i.depositor),
      sourceSigner: toBytes32(i.depositor),
      destinationCaller: ZERO_BYTES32, // anyone may deliver the mint
      value: i.value.toString(),
      salt: randomSalt(),
      hookData: "0x" as const,
    },
  };
}

export const burnIntentTypedData = (intent: ReturnType<typeof buildBurnIntent>) =>
  ({ domain, types, primaryType: "BurnIntent" as const, message: intent }) as const;

export interface GatewayAttestation {
  attestation: `0x${string}`;
  signature: `0x${string}`;
}

/** Exchange a signed burn intent for the attestation pair `gatewayMint` needs. */
export async function requestAttestation(
  intent: ReturnType<typeof buildBurnIntent>,
  signature: `0x${string}`,
): Promise<GatewayAttestation> {
  const res = await fetch(`${API}/v1/transfer`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify([{ burnIntent: intent, signature }]),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`gateway transfer: ${text.slice(0, 200)}`);
  const body = JSON.parse(text) as Partial<GatewayAttestation>;
  if (!body.attestation || !body.signature) throw new Error("gateway returned no attestation");
  return body as GatewayAttestation;
}

/**
 * Gateway's own schedule: 0.5 bps of the transfer, plus a fixed gas fee that
 * depends on the source chain. `maxFee` is a ceiling the signer accepts, so
 * quote it from these rather than sending an open-ended number.
 */
export const TRANSFER_FEE_BPS = 0.5;

const GAS_FEE_USDC: Record<number, bigint> = {
  0: 1_000_000n, // Ethereum
  1: 20_000n, // Avalanche
  6: 10_000n, // Base
};

export function gatewayFee(sourceDomain: number, value: bigint) {
  const transfer = (value * 5n) / 100_000n; // 0.5 bps
  const gas = GAS_FEE_USDC[sourceDomain] ?? 20_000n;
  return { transfer, gas, total: transfer + gas };
}

export type GatewaySourceId = SourceChainId;
