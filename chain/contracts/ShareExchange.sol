// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {InvestorAllowlist} from "./InvestorAllowlist.sol";
import {PropertyCatalog} from "./PropertyCatalog.sol";

/// @notice Escrows shares; exact ETH payment and share delivery happen atomically.
contract ShareExchange is ReentrancyGuard {
    using SafeERC20 for IERC20;
    struct Order {
        uint256 id;
        uint256 assetId;
        address seller;
        uint256 amount;
        uint256 priceWei;
        bool active;
        address buyer;
        uint256 settledAt;
    }

    PropertyCatalog public immutable catalog;
    InvestorAllowlist public immutable allowlist;
    uint256 private _nextId = 1;
    mapping(uint256 => Order) private _orders;
    event OrderCreated(uint256 indexed id, uint256 indexed assetId, address indexed seller, uint256 amount);
    event OrderSettled(uint256 indexed id, address indexed buyer, uint256 paidWei);
    event OrderCancelled(uint256 indexed id);

    constructor(address catalog_, address allowlist_) {
        require(catalog_ != address(0) && allowlist_ != address(0), "Invalid setup");
        catalog = PropertyCatalog(catalog_);
        allowlist = InvestorAllowlist(allowlist_);
    }

    function createOrder(uint256 assetId, uint256 amount) external nonReentrant returns (uint256 id) {
        PropertyCatalog.Asset memory asset = catalog.getAsset(assetId);
        require(asset.active && amount > 0, "Unavailable asset");
        require(allowlist.isAllowed(msg.sender), "Seller not approved");
        id = _nextId++;
        _orders[id] = Order(id, assetId, msg.sender, amount, asset.priceWei, true, address(0), 0);
        IERC20(asset.token).safeTransferFrom(msg.sender, address(this), amount);
        emit OrderCreated(id, assetId, msg.sender, amount);
    }

    function executeSettlement(uint256 id) external payable nonReentrant {
        Order storage order = _orders[id];
        require(order.active, "Inactive order");
        require(msg.sender != order.seller && allowlist.isAllowed(msg.sender), "Buyer not eligible");
        PropertyCatalog.Asset memory asset = catalog.getAsset(order.assetId);
        require(asset.active, "Asset inactive");
        uint256 total = order.amount * order.priceWei;
        require(msg.value == total, "Incorrect payment");
        order.active = false;
        order.buyer = msg.sender;
        order.settledAt = block.timestamp;
        IERC20(asset.token).safeTransfer(msg.sender, order.amount);
        (bool paid,) = payable(order.seller).call{value: total}("");
        require(paid, "Payment failed");
        emit OrderSettled(id, msg.sender, total);
    }

    function cancelOrder(uint256 id) external nonReentrant {
        Order storage order = _orders[id];
        require(order.active && msg.sender == order.seller, "Cannot cancel");
        order.active = false;
        address token = catalog.getAssetToken(order.assetId);
        IERC20(token).safeTransfer(order.seller, order.amount);
        emit OrderCancelled(id);
    }

    function getSettlement(uint256 id) external view returns (Order memory) {
        require(id > 0 && id < _nextId, "Unknown order");
        return _orders[id];
    }

    function getTotalOrders() external view returns (uint256) { return _nextId - 1; }
}
