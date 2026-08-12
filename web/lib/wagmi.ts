import { createConfig, http, injected } from "wagmi";
import { avalancheFuji, baseSepolia, sepolia } from "wagmi/chains";

import { arcTestnet } from "./chain";

/**
 * Arc is where the protocol lives; the other chains are only here so CCTP can
 * burn USDC on the source side before it is minted on Arc.
 */
export const wagmiConfig = createConfig({
  chains: [arcTestnet, baseSepolia, sepolia, avalancheFuji],
  connectors: [injected()],
  transports: {
    [arcTestnet.id]: http(),
    [baseSepolia.id]: http(),
    [sepolia.id]: http(),
    [avalancheFuji.id]: http(),
  },
  ssr: true,
});
