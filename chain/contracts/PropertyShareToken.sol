// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {IPropertyShare} from "./IPropertyShare.sol";

/// @notice One whole token is one indivisible fractional property share.
contract PropertyShareToken is ERC20, AccessControl, IPropertyShare {
    bytes32 public constant MINTER_ROLE = keccak256("MINTER_ROLE");
    uint256 public immutable maxSupply;

    constructor(string memory name_, string memory symbol_, uint256 maxSupply_, address admin_)
        ERC20(name_, symbol_)
    {
        require(maxSupply_ > 0 && admin_ != address(0), "Invalid setup");
        maxSupply = maxSupply_;
        _grantRole(DEFAULT_ADMIN_ROLE, admin_);
        _grantRole(MINTER_ROLE, admin_);
    }

    function decimals() public pure override returns (uint8) { return 0; }

    function mint(address to, uint256 amount) public virtual override onlyRole(MINTER_ROLE) {
        require(amount > 0 && totalSupply() + amount <= maxSupply, "Supply cap exceeded");
        _mint(to, amount);
    }

    function burn(uint256 amount) public virtual override { _burn(msg.sender, amount); }

    function transfer(address to, uint256 amount)
        public override(ERC20, IPropertyShare) returns (bool)
    { return super.transfer(to, amount); }

    function transferFrom(address from, address to, uint256 amount)
        public override(ERC20, IPropertyShare) returns (bool)
    { return super.transferFrom(from, to, amount); }

    function balanceOf(address account)
        public view override(ERC20, IPropertyShare) returns (uint256)
    { return super.balanceOf(account); }

    function totalSupply()
        public view override(ERC20, IPropertyShare) returns (uint256)
    { return super.totalSupply(); }
}
