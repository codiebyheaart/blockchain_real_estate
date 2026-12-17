import { BrowserProvider, Contract, ContractFactory, JsonRpcProvider, formatEther, isAddress, parseEther } from "ethers";

export const LOCAL_CHAIN_ID = 31337;
export const catalogAbi = [
  "function getTotalAssets() view returns (uint256)",
  "function getAsset(uint256) view returns (tuple(uint256 id,string name,string location,string metadataURI,uint256 valuationInr,uint256 priceWei,address token,bool active))",
  "function registerAsset(string,string,string,uint256,uint256,address) returns (uint256)",
  "event AssetRegistered(uint256 indexed id,address indexed token,string name)"
];
export const tokenAbi = [
  "function balanceOf(address) view returns (uint256)",
  "function totalSupply() view returns (uint256)",
  "function maxSupply() view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function mint(address,uint256)",
  "function transfer(address,uint256) returns (bool)",
  "function symbol() view returns (string)"
];
export const allowlistAbi = [
  "function isAllowed(address) view returns (bool)",
  "function addToAllowlist(address)",
  "function removeFromAllowlist(address)"
];
export const exchangeAbi = [
  "function getTotalOrders() view returns (uint256)",
  "function getSettlement(uint256) view returns (tuple(uint256 id,uint256 assetId,address seller,uint256 amount,uint256 priceWei,bool active,address buyer,uint256 settledAt))",
  "function createOrder(uint256,uint256) returns (uint256)",
  "function executeSettlement(uint256) payable",
  "function cancelOrder(uint256)",
  "event OrderCreated(uint256 indexed id,uint256 indexed assetId,address indexed seller,uint256 amount)",
  "event OrderSettled(uint256 indexed id,address indexed buyer,uint256 paidWei)",
  "event OrderCancelled(uint256 indexed id)"
];
export { formatEther, isAddress, parseEther, Contract, ContractFactory };

export async function getDeployment() {
  const response = await fetch("/deployment.json", { cache: "no-store" });
  if (!response.ok) return null;
  return response.json();
}
export function getReadProvider(deployment) {
  if (!deployment || deployment.chainId !== LOCAL_CHAIN_ID) return null;
  return new JsonRpcProvider("http://127.0.0.1:8545");
}
export async function connectWallet() {
  if (!window.ethereum) throw new Error("MetaMask is required to connect a wallet.");
  const provider = new BrowserProvider(window.ethereum);
  await provider.send("eth_requestAccounts", []);
  const signer = await provider.getSigner();
  const network = await provider.getNetwork();
  return { provider, signer, address: await signer.getAddress(), chainId: Number(network.chainId) };
}
export async function switchNetwork(chainId) {
  if (!window.ethereum) throw new Error("MetaMask is required.");
  const hex = "0x" + chainId.toString(16);
  try {
    await window.ethereum.request({ method: "wallet_switchEthereumChain", params: [{ chainId: hex }] });
  } catch (error) {
    if (error.code !== 4902 || chainId !== LOCAL_CHAIN_ID) throw error;
    await window.ethereum.request({
      method: "wallet_addEthereumChain",
      params: [{
        chainId: hex, chainName: "Hardhat Local", rpcUrls: ["http://127.0.0.1:8545"],
        nativeCurrency: { name: "ETH", symbol: "ETH", decimals: 18 }
      }]
    });
  }
}
export async function readPlatform(deployment, address, walletProvider) {
  const provider = walletProvider || getReadProvider(deployment);
  if (!provider) throw new Error("Connect a wallet to read this network.");
  const catalog = new Contract(deployment.catalog, catalogAbi, provider);
  const exchange = new Contract(deployment.exchange, exchangeAbi, provider);
  const allowlist = new Contract(deployment.allowlist, allowlistAbi, provider);
  const count = Number(await catalog.getTotalAssets());
  const assets = await Promise.all(Array.from({ length: count }, async (_, index) => {
    const row = await catalog.getAsset(index + 1);
    const token = new Contract(row.token, tokenAbi, provider);
    const [supply, cap, balance, symbol] = await Promise.all([
      token.totalSupply(), token.maxSupply(),
      address ? token.balanceOf(address) : Promise.resolve(0n), token.symbol()
    ]);
    return {
      id: Number(row.id), name: row.name, location: row.location, metadataURI: row.metadataURI,
      valuationInr: Number(row.valuationInr), priceWei: row.priceWei,
      token: row.token, active: row.active, supply: Number(supply), cap: Number(cap),
      balance: Number(balance), symbol
    };
  }));
  const orderCount = Number(await exchange.getTotalOrders());
  const orders = await Promise.all(Array.from({ length: orderCount }, async (_, index) => {
    const row = await exchange.getSettlement(index + 1);
    return {
      id: Number(row.id), assetId: Number(row.assetId), seller: row.seller,
      amount: Number(row.amount), priceWei: row.priceWei, active: row.active,
      buyer: row.buyer, settledAt: Number(row.settledAt)
    };
  }));
  const approved = address ? await allowlist.isAllowed(address) : false;
  const balanceEth = address ? formatEther(await provider.getBalance(address)) : "0";
  return { assets, orders, approved, balanceEth };
}
export async function readActivity(deployment, provider) {
  if (!provider) return [];
  const exchange = new Contract(deployment.exchange, exchangeAbi, provider);
  const [created, settled, cancelled] = await Promise.all([
    exchange.queryFilter(exchange.filters.OrderCreated(), 0),
    exchange.queryFilter(exchange.filters.OrderSettled(), 0),
    exchange.queryFilter(exchange.filters.OrderCancelled(), 0)
  ]);
  const events = [
    ...created.map(event => ({ event, type: "Order created", detail: `Order #${Number(event.args.id)} · ${Number(event.args.amount)} shares` })),
    ...settled.map(event => ({ event, type: "Purchase settled", detail: `Order #${Number(event.args.id)} · ${formatEther(event.args.paidWei)} ETH` })),
    ...cancelled.map(event => ({ event, type: "Order cancelled", detail: `Order #${Number(event.args.id)}` }))
  ].sort((a, b) => b.event.blockNumber - a.event.blockNumber).slice(0, 20);
  return Promise.all(events.map(async item => {
    const receipt = await provider.getTransactionReceipt(item.event.transactionHash);
    return {
      type: item.type, detail: item.detail, hash: item.event.transactionHash,
      block: item.event.blockNumber, from: receipt?.from || "",
      to: receipt?.to || "", gas: receipt ? formatEther(receipt.gasUsed * receipt.gasPrice) : "—",
      status: receipt?.status === 1 ? "Confirmed" : "Failed"
    };
  }));
}
