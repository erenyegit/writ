# Writ

**Fully collateralized BTC options with instant USDC premiums, built for [Arc](https://docs.arc.io).**

Writers sell European options to the protocol desk and receive the premium the moment the
trade executes. Every position is collateralized at its maximum possible payout, so there
are no liquidations, no margin calls, and no pooled risk. Settlement reads the first Pyth
price published at or after expiry — *when* you settle can never change *what* you get.

> Testnet MVP. Unaudited. Use testnet funds only.

## Products

| Product | Writer locks | Max payout | Pays at expiry |
| --- | --- | --- | --- |
| Cash-secured put | `strike × qty` USDC | `strike × qty` | `max(strike − S, 0) × qty` |
| Capped call (call spread) | `(cap − strike) × qty` USDC | `(cap − strike) × qty` | `min(max(S − strike, 0), cap − strike) × qty` |
| Covered call | `qty` cirBTC | `qty` cirBTC | `max(S − strike, 0) / S × qty` |

A USDC-collateralized call has to be capped, because unbounded upside cannot be pre-funded
in cash. A covered call posts the underlying instead, and `(S − strike) / S < 1` for every
strike above zero — so `qty` covers its own upside at any settlement price and no cap is
needed. The two collateral assets are accounted for separately and each satisfies its own
solvency invariant.

Premiums are quoted off-chain by a Black-Scholes desk engine, signed as EIP-712 typed data,
and verified on-chain — the desk can only set premiums, never touch collateral beyond the
signed trade.

## Why Arc

- **USDC is native gas** — one asset for collateral, premiums, payouts *and* fees.
- **Sub-second deterministic finality** — trades and settlements are final on inclusion.
- **Pyth on Arc testnet** — `parsePriceFeedUpdatesUnique` gives manipulation-resistant
  "first tick after expiry" settlement, with archived payloads (settle any time).
- **Circle's own rails** — CCTP and Gateway bring USDC to Arc from another chain, and
  cirBTC backs covered calls; all three are live on Arc testnet.
- **Privacy roadmap** — the oracle and privacy backends are behind adapters, so encrypted
  position sizes can ship as Arc's confidential compute stack (APS) goes live.

## Repository layout

```
contracts/   Foundry — WritOptions core, PythAdapter, tests (51 passing incl. two fuzz
             invariants, one per collateral asset)
web/         Next.js app: trade, positions and fund (CCTP + Gateway) UI, plus the desk
             itself served as /api routes (Black-Scholes quoting + EIP-712 signing)
pricing/     settlement keeper script + optional standalone desk service
```

## Architecture

```
   writer                    desk (off-chain)                Arc (on-chain)
     │  1. request quote        │                                │
     ├───────────────────────► /quote                            │
     │  2. signed EIP-712 quote │  Black-Scholes vs Pyth spot    │
     ◄───────────────────────── │                                │
     │  3. writeOption(quote, sig)                               │
     ├──────────────────────────────────────────────────────────►│ verify sig,
     │        premium (USDC) instantly ◄─────────────────────────│ lock collateral
     │                                                           │
     │  4. after expiry: settle(id, pythUpdate)                  │
     ├──────────────────────────────────────────────────────────►│ first-tick-after-
     │        collateral − payout back ◄─────────────────────────│ expiry price
```

- `WritOptions.sol` — positions, desk accounting, EIP-712 quote verification,
  settlement. Solvency invariant: `USDC balance == deskBalance + totalOpenCollateral`
  (fuzz-tested).
- `PythAdapter.sol` — `IOracleAdapter` implementation over Pyth's
  `parsePriceFeedUpdatesUnique` with confidence-interval and exponent guards. The core
  never talks to a concrete oracle directly.

## Quickstart

```bash
# 1. Contracts — build & test
cd contracts
npm install && forge install foundry-rs/forge-std
forge test

# 2. App (UI + desk API in one — quotes signed with a dev key by default)
cd ../
pnpm install
pnpm web:dev            # http://localhost:3000  (+ /api/market, /api/quote)
```

## Deploy to Arc testnet

```bash
cd contracts
cp .env.example .env    # fill DEPLOYER_PRIVATE_KEY and QUOTE_SIGNER
source .env
forge script script/Deploy.s.sol --rpc-url arc_testnet --broadcast
```

Then:

1. Put the deployed core address into `web/.env.local` (`NEXT_PUBLIC_CORE_ADDRESS`)
   and set `QUOTER_PRIVATE_KEY` (the desk signer) for the API routes.
2. Fund the desk: `cast send $USDC "approve(address,uint256)" <core> <amount>` then
   `cast send <core> "depositDesk(uint256)" <amount>` from the owner account.
3. Get testnet USDC from <https://faucet.circle.com>.

### Hosting (Vercel)

The whole app — UI and desk — deploys as one Vercel project: root directory `web`,
environment variables `NEXT_PUBLIC_CORE_ADDRESS`, `CORE_ADDRESS` and
`QUOTER_PRIVATE_KEY`. No separate server is required.

### Arc testnet constants

| What | Address |
| --- | --- |
| Chain ID | `5042002` |
| RPC | `https://rpc.testnet.arc.network` |
| Explorer | `https://testnet.arcscan.app` |
| USDC (ERC-20 view of native) | `0x3600000000000000000000000000000000000000` |
| Pyth | `0x2880aB155794e7179c9eE2e38200202908C17B43` |
| BTC/USD feed id | `0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43` |
| cirBTC (covered-call collateral) | `0xf0C4a4CE82A5746AbAAd9425360Ab04fbBA432BF` |
| CCTP TokenMessengerV2 · domain 26 | `0x8FE6B999Dc680CcFDD5Bf7EB0974218be2542DAA` |
| CCTP MessageTransmitterV2 | `0xE737e5cEBEEBa77EFE34D4aa090756590b1CE275` |
| Gateway Wallet / Minter | `0x0077777d7EBA4688BDeF3E311b846F25870A19B9` / `0x0022222ABE238Cc2C7Bb1f21003F0a260052475B` |

### Current deployment (Arc testnet)

| Contract | Address |
| --- | --- |
| WritOptions | `0x4fc13bD500eD9447aa1c806f34B4926a12666E6D` |
| PythAdapter | `0xb19856c8201e76b1a716871d160fae34e53d3003` |

Both are verified with source on `testnet.arcscan.app`.

## Design notes

**Scales.** Prices and quantities use 1e8 (Pyth-native for BTC/USD); USDC uses 1e6.
Collateral rounds up, payouts round down, so `payout ≤ collateral` holds unconditionally.

**Arc-specific care.** USDC on Arc is one asset with two views (native 18-decimal /
ERC-20 6-decimal). The protocol only uses the ERC-20 interface; the only native-value
path is the Pyth update fee forwarded through `settle()`. Expiry comparisons tolerate
Arc's non-monotonic (non-decreasing) timestamps because the oracle's publishTime — not
`block.timestamp` — is the settlement authority.

**MVP trust assumptions.** (1) The desk quote signer prices fairly; it cannot move
collateral. (2) After `fallbackDelay` (default 3 days) past expiry the owner can settle
with a manual price as an oracle-outage escape hatch. Both are explicit, temporary, and
designed out in later phases (RFQ maker competition; permissionless keeper settlement).

## Roadmap

- **Phase 0 (this repo):** transparent desk MVP on Arc testnet.
- **Phase 1:** confidential position sizes at the application layer (homomorphic
  commitments + range proofs, auditor viewing keys) behind the same adapter seam.
- **Phase 2:** migrate confidentiality to Arc's native privacy stack when it ships;
  RFQ maker auctions; EURC/USDC FX options; USYC yield-bearing collateral.

## License

MIT
