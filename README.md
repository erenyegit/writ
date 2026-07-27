# Arcanum

**Cash-settled BTC options with instant USDC premiums, built for [Arc](https://docs.arc.io).**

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

Premiums are quoted off-chain by a Black-Scholes desk engine, signed as EIP-712 typed data,
and verified on-chain — the desk can only set premiums, never touch collateral beyond the
signed trade.

## Why Arc

- **USDC is native gas** — one asset for collateral, premiums, payouts *and* fees.
- **Sub-second deterministic finality** — trades and settlements are final on inclusion.
- **Pyth on Arc testnet** — `parsePriceFeedUpdatesUnique` gives manipulation-resistant
  "first tick after expiry" settlement, with archived payloads (settle any time).
- **Privacy roadmap** — the oracle and privacy backends are behind adapters, so encrypted
  position sizes can ship as Arc's confidential compute stack (APS) goes live.

## Repository layout

```
contracts/   Foundry — ArcanumOptions core, PythAdapter, tests (36 passing incl. fuzz)
pricing/     TypeScript desk: Black-Scholes quoting + EIP-712 signing (Hono service)
web/         Next.js app: trade + positions, wagmi/viem against Arc testnet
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

- `ArcanumOptions.sol` — positions, desk accounting, EIP-712 quote verification,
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

# 2. Pricing desk (quotes signed with a dev key by default)
cd ../
pnpm install
pnpm pricing:dev        # http://localhost:8787  (/health, /market, /quote)

# 3. Web app
pnpm web:dev            # http://localhost:3000
```

## Deploy to Arc testnet

```bash
cd contracts
cp .env.example .env    # fill DEPLOYER_PRIVATE_KEY and QUOTE_SIGNER
source .env
forge script script/Deploy.s.sol --rpc-url arc_testnet --broadcast
```

Then:

1. Put the deployed core address into `pricing/.env` (`CORE_ADDRESS`) and
   `web/.env.local` (`NEXT_PUBLIC_CORE_ADDRESS`).
2. Fund the desk: `cast send $USDC "approve(address,uint256)" <core> <amount>` then
   `cast send <core> "depositDesk(uint256)" <amount>` from the owner account.
3. Get testnet USDC from <https://faucet.circle.com>.

### Arc testnet constants

| What | Address |
| --- | --- |
| Chain ID | `5042002` |
| RPC | `https://rpc.testnet.arc.network` |
| Explorer | `https://testnet.arcscan.app` |
| USDC (ERC-20 view of native) | `0x3600000000000000000000000000000000000000` |
| Pyth | `0x2880aB155794e7179c9eE2e38200202908C17B43` |
| BTC/USD feed id | `0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43` |

### Current deployment (Arc testnet)

| Contract | Address |
| --- | --- |
| ArcanumOptions | `0x7cf9c13265ce1c3f953f868a4ad30728a616892b` |
| PythAdapter | `0x090c3b72dfdd259f8c63b75421a259132c947c1d` |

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
