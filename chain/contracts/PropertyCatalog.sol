// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";

contract PropertyCatalog is AccessControl {
    struct Asset {
        uint256 id;
        string name;
        string location;
        string metadataURI;
        uint256 valuationInr;
        uint256 priceWei;
        address token;
        bool active;
    }

    uint256 private _nextId = 1;
    mapping(uint256 => Asset) private _assets;
    mapping(address => bool) public tokenRegistered;
    event AssetRegistered(uint256 indexed id, address indexed token, string name);
    event AssetStatusChanged(uint256 indexed id, bool active);

    constructor(address admin_) {
        require(admin_ != address(0), "Invalid admin");
        _grantRole(DEFAULT_ADMIN_ROLE, admin_);
    }

    function registerAsset(
        string calldata name_, string calldata location_, string calldata metadataURI_,
        uint256 valuationInr_, uint256 priceWei_, address token_
    ) external onlyRole(DEFAULT_ADMIN_ROLE) returns (uint256 id) {
        require(bytes(name_).length > 0 && token_.code.length > 0, "Invalid asset");
        require(valuationInr_ > 0 && priceWei_ > 0, "Invalid pricing");
        require(!tokenRegistered[token_], "Token already registered");
        id = _nextId++;
        _assets[id] = Asset(id, name_, location_, metadataURI_, valuationInr_, priceWei_, token_, true);
        tokenRegistered[token_] = true;
        emit AssetRegistered(id, token_, name_);
    }

    function getAsset(uint256 id) external view returns (Asset memory) {
        require(id > 0 && id < _nextId, "Unknown asset");
        return _assets[id];
    }

    function updateAssetStatus(uint256 id, bool active_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        require(id > 0 && id < _nextId, "Unknown asset");
        _assets[id].active = active_;
        emit AssetStatusChanged(id, active_);
    }

    function getAssetToken(uint256 id) external view returns (address) {
        require(id > 0 && id < _nextId, "Unknown asset");
        return _assets[id].token;
    }

    function getTotalAssets() external view returns (uint256) { return _nextId - 1; }
}
