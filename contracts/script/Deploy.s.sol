// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {Script, console2} from "forge-std/Script.sol";

import {ArcanumOptions} from "../src/ArcanumOptions.sol";
import {PythAdapter} from "../src/adapters/PythAdapter.sol";

/// @notice Deploys PythAdapter + ArcanumOptions to Arc testnet.
///
/// Env:
///   DEPLOYER_PRIVATE_KEY  deployer key (fund with testnet USDC via faucet.circle.com)
///   USDC_ADDRESS          0x3600000000000000000000000000000000000000 (Arc testnet)
///   PYTH_ADDRESS          0x2880aB155794e7179c9eE2e38200202908C17B43 (Arc testnet)
///   BTC_USD_FEED_ID       0xe62df6c8b4a85fe1a67db44dc12de5db330f7ac66b72dc658afedf0f4a415b43
///   QUOTE_SIGNER          address of the pricing service's signer key
///
/// Run:
///   forge script script/Deploy.s.sol --rpc-url arc_testnet --broadcast
contract Deploy is Script {
    function run() external {
        uint256 deployerKey = vm.envUint("DEPLOYER_PRIVATE_KEY");
        address usdcAddr = vm.envAddress("USDC_ADDRESS");
        address pythAddr = vm.envAddress("PYTH_ADDRESS");
        bytes32 feedId = vm.envBytes32("BTC_USD_FEED_ID");
        address quoteSigner = vm.envAddress("QUOTE_SIGNER");

        vm.startBroadcast(deployerKey);
        PythAdapter adapter = new PythAdapter(pythAddr, feedId);
        ArcanumOptions core = new ArcanumOptions(usdcAddr, address(adapter), quoteSigner);
        vm.stopBroadcast();

        console2.log("PythAdapter:   ", address(adapter));
        console2.log("ArcanumOptions:", address(core));
    }
}
