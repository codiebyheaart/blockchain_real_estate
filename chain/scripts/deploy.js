const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const [admin, demoInvestor] = await hre.ethers.getSigners();
  const Allowlist = await hre.ethers.getContractFactory("InvestorAllowlist");
  const Catalog = await hre.ethers.getContractFactory("PropertyCatalog");
  const Token = await hre.ethers.getContractFactory("CompliantPropertyShare");
  const Exchange = await hre.ethers.getContractFactory("ShareExchange");

  const allowlist = await Allowlist.deploy(admin.address);
  await allowlist.waitForDeployment();
  const catalog = await Catalog.deploy(admin.address);
  await catalog.waitForDeployment();
  const token = await Token.deploy(
    "Sunrise Residency Shares", "SUNRISE", 10000,
    admin.address, await allowlist.getAddress()
  );
  await token.waitForDeployment();
  const exchange = await Exchange.deploy(await catalog.getAddress(), await allowlist.getAddress());
  await exchange.waitForDeployment();

  await (await allowlist.addToAllowlist(admin.address)).wait();
  await (await allowlist.addToAllowlist(await exchange.getAddress())).wait();
  if (hre.network.name === "localhost" && demoInvestor) {
    await (await allowlist.addToAllowlist(demoInvestor.address)).wait();
  }
  await (await token.mint(admin.address, 10000)).wait();
  await (await catalog.registerAsset(
    "Sunrise Residency", "Bengaluru, Karnataka", "demo://sunrise-residency",
    10000000, hre.ethers.parseEther("0.0001"), await token.getAddress()
  )).wait();
  await (await token.approve(await exchange.getAddress(), 2500)).wait();
  await (await exchange.createOrder(1, 2500)).wait();

  const network = await hre.ethers.provider.getNetwork();
  const deployment = {
    chainId: Number(network.chainId),
    network: hre.network.name,
    admin: admin.address,
    allowlist: await allowlist.getAddress(),
    catalog: await catalog.getAddress(),
    token: await token.getAddress(),
    exchange: await exchange.getAddress(),
    initialOrderId: 1
  };
  const destination = path.resolve(__dirname, "../../client/public/deployment.json");
  fs.mkdirSync(path.dirname(destination), { recursive: true });
  fs.writeFileSync(destination, JSON.stringify(deployment, null, 2));
  const tokenArtifact = await hre.artifacts.readArtifact("CompliantPropertyShare");
  fs.writeFileSync(path.resolve(__dirname, "../../client/public/CompliantPropertyShare.json"), JSON.stringify({ abi: tokenArtifact.abi, bytecode: tokenArtifact.bytecode }));
  console.log("Deployment written to", destination);
  console.log(deployment);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

