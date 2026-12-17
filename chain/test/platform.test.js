const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("Estate Ledger settlement and permissions", function () {
  async function setup() {
    const [admin, buyer, outsider] = await ethers.getSigners();
    const allowlist = await (await ethers.getContractFactory("InvestorAllowlist")).deploy(admin.address);
    const catalog = await (await ethers.getContractFactory("PropertyCatalog")).deploy(admin.address);
    const token = await (await ethers.getContractFactory("CompliantPropertyShare")).deploy(
      "Sunrise Residency Shares", "SUNRISE", 10000, admin.address, await allowlist.getAddress()
    );
    const exchange = await (await ethers.getContractFactory("ShareExchange")).deploy(
      await catalog.getAddress(), await allowlist.getAddress()
    );
    await allowlist.addToAllowlist(admin.address);
    await allowlist.addToAllowlist(buyer.address);
    await allowlist.addToAllowlist(await exchange.getAddress());
    await token.mint(admin.address, 10000);
    await catalog.registerAsset(
      "Sunrise Residency", "Bengaluru", "demo://sunrise", 10000000,
      ethers.parseEther("0.0001"), await token.getAddress()
    );
    await token.approve(await exchange.getAddress(), 100);
    await exchange.createOrder(1, 100);
    return { admin, buyer, outsider, allowlist, catalog, token, exchange };
  }

  it("settles exact payment and shares atomically", async function () {
    const { buyer, token, exchange } = await setup();
    await expect(exchange.connect(buyer).executeSettlement(1, { value: ethers.parseEther("0.01") }))
      .to.emit(exchange, "OrderSettled");
    expect(await token.balanceOf(buyer.address)).to.equal(100n);
    expect((await exchange.getSettlement(1)).active).to.equal(false);
    await expect(exchange.connect(buyer).executeSettlement(1, { value: ethers.parseEther("0.01") }))
      .to.be.revertedWith("Inactive order");
  });

  it("rejects unapproved buyers, incorrect payment, and unapproved transfers", async function () {
    const { admin, buyer, outsider, token, exchange } = await setup();
    await expect(exchange.connect(outsider).executeSettlement(1, { value: ethers.parseEther("0.01") }))
      .to.be.revertedWith("Buyer not eligible");
    await expect(exchange.connect(buyer).executeSettlement(1, { value: 1 }))
      .to.be.revertedWith("Incorrect payment");
    await expect(token.connect(admin).transfer(outsider.address, 1))
      .to.be.revertedWith("Recipient not approved");
  });

  it("enforces admin roles, supply cap, and pause", async function () {
    const { admin, buyer, outsider, allowlist, token } = await setup();
    await expect(allowlist.connect(outsider).addToAllowlist(outsider.address)).to.be.reverted;
    await expect(token.connect(outsider).mint(outsider.address, 1)).to.be.reverted;
    await expect(token.mint(admin.address, 1)).to.be.revertedWith("Supply cap exceeded");
    await token.pause();
    await expect(token.transfer(buyer.address, 1)).to.be.revertedWith("Transfers paused");
  });

  it("returns escrowed shares on cancellation and locks inactive assets", async function () {
    const { admin, buyer, catalog, token, exchange } = await setup();
    await expect(exchange.connect(buyer).cancelOrder(1)).to.be.revertedWith("Cannot cancel");
    await exchange.cancelOrder(1);
    expect(await token.balanceOf(admin.address)).to.equal(10000n);
    await catalog.updateAssetStatus(1, false);
    await token.approve(await exchange.getAddress(), 1);
    await expect(exchange.createOrder(1, 1)).to.be.revertedWith("Unavailable asset");
  });
});

