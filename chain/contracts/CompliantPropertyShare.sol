// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {PropertyShareToken} from "./PropertyShareToken.sol";
import {InvestorAllowlist} from "./InvestorAllowlist.sol";

contract CompliantPropertyShare is PropertyShareToken, Pausable {
    InvestorAllowlist public immutable allowlist;

    constructor(
        string memory name_, string memory symbol_, uint256 maxSupply_,
        address admin_, address allowlist_
    ) PropertyShareToken(name_, symbol_, maxSupply_, admin_) {
        require(allowlist_ != address(0), "Invalid allowlist");
        allowlist = InvestorAllowlist(allowlist_);
    }

    function canTransfer(address from, address to) external view returns (bool) {
        return !paused() && allowlist.isAllowed(from) && allowlist.isAllowed(to);
    }

    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) { _pause(); }
    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) { _unpause(); }

    function _update(address from, address to, uint256 amount) internal override {
        require(!paused(), "Transfers paused");
        if (from != address(0)) require(allowlist.isAllowed(from), "Sender not approved");
        if (to != address(0)) require(allowlist.isAllowed(to), "Recipient not approved");
        super._update(from, to, amount);
    }
}
