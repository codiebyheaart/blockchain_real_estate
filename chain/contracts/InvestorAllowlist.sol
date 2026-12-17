// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

contract InvestorAllowlist is AccessControl {
    mapping(address => bool) private _approved;
    event InvestorStatusChanged(address indexed investor, bool approved);

    constructor(address admin_) {
        require(admin_ != address(0), "Invalid admin");
        _grantRole(DEFAULT_ADMIN_ROLE, admin_);
    }

    function addToAllowlist(address investor) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _set(investor, true);
    }

    function removeFromAllowlist(address investor) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _set(investor, false);
    }

    function batchAllowlist(address[] calldata investors) external onlyRole(DEFAULT_ADMIN_ROLE) {
        for (uint256 i = 0; i < investors.length; ++i) _set(investors[i], true);
    }

    function isAllowed(address investor) external view returns (bool) { return _approved[investor]; }

    function _set(address investor, bool value) private {
        require(investor != address(0), "Invalid investor");
        _approved[investor] = value;
        emit InvestorStatusChanged(investor, value);
    }
}
