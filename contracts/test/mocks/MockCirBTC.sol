// SPDX-License-Identifier: MIT
pragma solidity ^0.8.26;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// @notice Stand-in for Circle Wrapped Bitcoin, which uses 8 decimals — the
/// same scale as the `qty` field, so covered-call collateral is one for one.
contract MockCirBTC is ERC20 {
    constructor() ERC20("Circle Wrapped Bitcoin", "cirBTC") {}

    function decimals() public pure override returns (uint8) {
        return 8;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}
