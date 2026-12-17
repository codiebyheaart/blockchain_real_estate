import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownLeft, ArrowLeftRight, ArrowRight, ArrowUpRight, BadgeCheck, Building2,
  Check, ChevronDown, CircleHelp, Coins, ExternalLink, FileCheck2,
  LayoutDashboard, MapPin, Menu, MoreHorizontal, Plus, Search, ShieldCheck,
  TrendingUp, Wallet, X
} from "lucide-react";
import {
  allowlistAbi, catalogAbi, connectWallet, Contract, ContractFactory, exchangeAbi,
  formatEther, getDeployment, getReadProvider, isAddress, parseEther,
  readActivity, readPlatform, switchNetwork, tokenAbi
} from "./lib/chain.js";

const demoAsset = {
  id: 1, name: "Sunrise Residency", location: "Bengaluru, Karnataka",
  valuationInr: 10000000, priceWei: parseEther("0.0001"),
  token: "", active: true, supply: 10000, cap: 10000, balance: 0, symbol: "SUNRISE"
};
const demoOrder = {
  id: 1, assetId: 1, seller: "", amount: 2500,
  priceWei: parseEther("0.0001"), active: true
};
const initialPlatform = { assets: [demoAsset], orders: [demoOrder], approved: false, balanceEth: "0" };
const money = value => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);
const short = value => value ? `${value.slice(0, 6)}…${value.slice(-4)}` : "—";
const percent = (part, total) => total ? ((part / total) * 100).toFixed(2).replace(/\.00$/, "") : "0";
const getError = error => error?.shortMessage || error?.reason || error?.message?.split("\n")[0] || "Something went wrong.";

function Logo() {
  return <div className="brand"><span className="brand-mark"><Building2 size={20} strokeWidth={2.2} /></span><span>estate<span className="brand-light">ledger</span><small>REAL ASSETS. REAL ACCESS.</small></span></div>;
}
function StatusPill({ live }) {
  return <span className={`status-pill ${live ? "live" : ""}`}><span className="status-dot" />{live ? "Live local chain" : "Preview mode"}</span>;
}
function Metric({ icon: Icon, label, value, note, dark }) {
  return <div className={`metric ${dark ? "metric-dark" : ""}`}><span className="metric-icon"><Icon size={20} /></span><div><span className="metric-label">{label}</span><strong>{value}</strong><span className="metric-note">{note}</span></div></div>;
}
function Empty({ icon: Icon, title, children }) {
  return <div className="empty"><span className="empty-icon"><Icon size={27} /></span><h3>{title}</h3><p>{children}</p></div>;
}
function App() {
  const [view, setView] = useState("overview");
  const [deployment, setDeployment] = useState(null);
  const [chainReady, setChainReady] = useState(false);
  const [wallet, setWallet] = useState(null);
  const [platform, setPlatform] = useState(initialPlatform);
  const [activity, setActivity] = useState([]);
  const [gasEstimate, setGasEstimate] = useState(null);
  const [requests, setRequests] = useState([]);
  const [busy, setBusy] = useState("");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState(null);
  const [mobileNav, setMobileNav] = useState(false);
  const [sellAmount, setSellAmount] = useState("");
  const [transferForm, setTransferForm] = useState({ to: "", amount: "" });
  const [assetForm, setAssetForm] = useState({
    name: "", symbol: "", location: "", valuation: "", supply: "",
    priceEth: "", metadataURI: ""
  });

  const live = Boolean(deployment && chainReady);
  const isAdmin = Boolean(wallet && deployment && wallet.address.toLowerCase() === deployment.admin.toLowerCase());
  const activeAssets = platform.assets.filter(asset => asset.active);
  const primary = activeAssets[0] || platform.assets[0] || demoAsset;
  const openOrders = platform.orders.filter(order => order.active);
  const featuredOrder = openOrders.find(order => order.assetId === primary.id);
  const ownedAssets = platform.assets.filter(asset => asset.balance > 0);
  const myOrders = wallet ? platform.orders.filter(order => order.active && order.seller.toLowerCase() === wallet.address.toLowerCase()) : [];
  const totalValue = ownedAssets.reduce((sum, asset) => sum + asset.balance * asset.valuationInr / asset.cap, 0);
  const connected = Boolean(wallet);
  const validNetwork = !wallet || !deployment || wallet.chainId === deployment.chainId;

  const refresh = useCallback(async (dep, currentWallet) => {
    if (!dep) return;
    const provider = currentWallet?.chainId === dep.chainId
      ? currentWallet.provider : getReadProvider(dep);
    if (!provider) return;
    const data = await readPlatform(dep, currentWallet?.chainId === dep.chainId ? currentWallet.address : null, provider);
    setPlatform(data);
    setChainReady(true);
    try { setActivity(await readActivity(dep, provider)); } catch { setActivity([]); }
  }, []);

  const loadRequests = useCallback(async (dep, provider) => {
    try {
      const response = await fetch("/api/verification");
      if (!response.ok) return;
      const rows = await response.json();
      const reader = provider || getReadProvider(dep);
      if (dep && reader) {
        const list = new Contract(dep.allowlist, allowlistAbi, reader);
        const enriched = await Promise.all(rows.map(async row => ({
          ...row, onChainApproved: await list.isAllowed(row.wallet)
        })));
        setRequests(enriched);
      } else setRequests(rows);
    } catch { /* API or chain may be unavailable in preview mode */ }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const dep = await getDeployment();
        if (!mounted || !dep) return;
        setDeployment(dep);
        await refresh(dep, null);
      } catch { if (mounted) { setPlatform(initialPlatform); setChainReady(false); } }
      if (mounted) loadRequests();
    })();
    return () => { mounted = false; };
  }, [refresh, loadRequests]);

  useEffect(() => {
    if (!window.ethereum) return;
    const changed = () => {
      setWallet(null);
      setNotice("Wallet changed. Connect again to refresh your account.");
    };
    window.ethereum.on("accountsChanged", changed);
    window.ethereum.on("chainChanged", changed);
    return () => {
      window.ethereum.removeListener("accountsChanged", changed);
      window.ethereum.removeListener("chainChanged", changed);
    };
  }, []);

  useEffect(() => {
    let active = true;
    setGasEstimate(null);
    if (modal?.type !== "buy" || !wallet || !deployment || !validNetwork || !platform.approved) return;
    (async () => {
      try {
        const total = modal.order.priceWei * BigInt(modal.order.amount);
        const exchange = new Contract(deployment.exchange, exchangeAbi, wallet.signer);
        const [gas, fees] = await Promise.all([
          exchange.executeSettlement.estimateGas(modal.order.id, { value: total }),
          wallet.provider.getFeeData()
        ]);
        const price = fees.gasPrice || fees.maxFeePerGas;
        if (active && price) setGasEstimate(formatEther(gas * price));
      } catch { if (active) setGasEstimate(null); }
    })();
    return () => { active = false; };
  }, [modal, wallet, deployment, validNetwork, platform.approved]);
  async function connect() {
    setBusy("Connecting wallet");
    setNotice("");
    try {
      const next = await connectWallet();
      setWallet(next);
      if (deployment) { await refresh(deployment, next); await loadRequests(deployment, next.provider); }
    } catch (error) { setNotice(getError(error)); }
    finally { setBusy(""); }
  }

  async function switchToDeployment() {
    try {
      await switchNetwork(deployment.chainId);
      const next = await connectWallet();
      setWallet(next);
      await refresh(deployment, next);
    } catch (error) { setNotice(getError(error)); }
  }

  async function run(label, action) {
    if (!deployment) return setNotice("Deploy the contracts to enable transactions.");
    if (!wallet) return connect();
    if (!validNetwork) return setNotice("Switch your wallet to the deployed network first.");
    setBusy(label);
    setNotice("");
    try {
      await action();
      await refresh(deployment, wallet);
      await loadRequests(deployment, wallet.provider);
      setModal(null);
      setNotice(`${label} confirmed on-chain.`);
    } catch (error) { setNotice(getError(error)); }
    finally { setBusy(""); }
  }

  function contract(address, abi) { return new Contract(address, abi, wallet.signer); }
  async function buy(order) {
    await run("Purchase", async () => {
      if (!platform.approved) throw new Error("Your wallet must be approved before purchasing.");
      const total = order.priceWei * BigInt(order.amount);
      await (await contract(deployment.exchange, exchangeAbi).executeSettlement(order.id, { value: total })).wait();
    });
  }
  async function createOrder(asset) {
    await run("Listing", async () => {
      const amount = Number(sellAmount);
      if (!Number.isSafeInteger(amount) || amount < 1 || amount > asset.balance) throw new Error("Enter a valid share amount.");
      await (await contract(asset.token, tokenAbi).approve(deployment.exchange, amount)).wait();
      await (await contract(deployment.exchange, exchangeAbi).createOrder(asset.id, amount)).wait();
      setSellAmount("");
    });
  }
  async function cancelOrder(order) {
    await run("Order cancellation", async () => {
      await (await contract(deployment.exchange, exchangeAbi).cancelOrder(order.id)).wait();
    });
  }
  async function transfer(asset) {
    await run("Transfer", async () => {
      const amount = Number(transferForm.amount);
      if (!isAddress(transferForm.to) || !Number.isSafeInteger(amount) || amount < 1 || amount > asset.balance) {
        throw new Error("Enter a valid recipient and share amount.");
      }
      const allowed = await contract(deployment.allowlist, allowlistAbi).isAllowed(transferForm.to);
      if (!allowed) throw new Error("The recipient wallet is not approved.");
      await (await contract(asset.token, tokenAbi).transfer(transferForm.to, amount)).wait();
      setTransferForm({ to: "", amount: "" });
    });
  }
  async function requestVerification() {
    if (!wallet) return connect();
    setBusy("Submitting request");
    setNotice("");
    try {
      const signature = await wallet.signer.signMessage(`Estate Ledger verification request: ${wallet.address}`);
      const response = await fetch("/api/verification", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ wallet: wallet.address, signature })
      });
      if (!response.ok) throw new Error((await response.json()).error || "API unavailable");
      await loadRequests(deployment, wallet.provider);
      setNotice("Verification request submitted. An administrator can review your wallet.");
    } catch (error) { setNotice(getError(error)); }
    finally { setBusy(""); }
  }
  async function approveInvestor(address, approved) {
    await run(approved ? "Wallet approval" : "Approval removal", async () => {
      const list = contract(deployment.allowlist, allowlistAbi);
      await (await (approved ? list.addToAllowlist(address) : list.removeFromAllowlist(address))).wait();
    });
  }
  async function registerAsset(event) {
    event.preventDefault();
    await run("Property registration", async () => {
      const supply = Number(assetForm.supply);
      const valuation = Number(assetForm.valuation);
      if (!assetForm.name.trim() || !assetForm.symbol.trim() || !assetForm.location.trim()
        || !Number.isSafeInteger(supply) || supply < 1 || !Number.isSafeInteger(valuation) || valuation < 1
        || !(Number(assetForm.priceEth) > 0)) throw new Error("Complete all property fields with valid positive values.");
      const response = await fetch("/CompliantPropertyShare.json");
      if (!response.ok) throw new Error("Compile contracts and deploy locally to generate the token artifact.");
      const artifact = await response.json();
      const factory = new ContractFactory(artifact.abi, artifact.bytecode, wallet.signer);
      const token = await factory.deploy(
        `${assetForm.name.trim()} Shares`, assetForm.symbol.trim().toUpperCase(), supply,
        wallet.address, deployment.allowlist
      );
      await token.waitForDeployment();
      await (await token.mint(wallet.address, supply)).wait();
      await (await contract(deployment.catalog, catalogAbi).registerAsset(
        assetForm.name.trim(), assetForm.location.trim(), assetForm.metadataURI.trim(),
        valuation, parseEther(assetForm.priceEth), await token.getAddress()
      )).wait();
      setAssetForm({ name: "", symbol: "", location: "", valuation: "", supply: "", priceEth: "", metadataURI: "" });
    });
  }

  const nav = [
    { id: "overview", label: "Overview", icon: LayoutDashboard },
    { id: "marketplace", label: "Marketplace", icon: Building2 },
    { id: "portfolio", label: "My portfolio", icon: Coins },
    { id: "activity", label: "Transactions", icon: ArrowLeftRight }
  ];
  const management = [
    { id: "verification", label: "Verification", icon: ShieldCheck },
    { id: "admin", label: "Admin studio", icon: FileCheck2 }
  ];
  function navButton(item) {
    const Icon = item.icon;
    return <button key={item.id} className={`nav-link ${view === item.id ? "selected" : ""}`} onClick={() => { setView(item.id); setMobileNav(false); }}>
      <Icon size={19} strokeWidth={1.9} /><span>{item.label}</span>{view === item.id && <span className="nav-indicator" />}
    </button>;
  }
  const propertyCard = asset => {
    const order = openOrders.find(row => row.assetId === asset.id);
    return <article className="property-card" key={asset.id}>
      <div className="property-visual"><img src="/property.svg" alt="Illustration of a modern apartment building" /><span className="property-tag"><span className="tiny-dot" /> {asset.active ? "Available" : "Paused"}</span></div>
      <div className="property-content">
        <div className="property-title-row"><div><h3>{asset.name}</h3><p><MapPin size={14} />{asset.location}</p></div><span className="property-menu"><MoreHorizontal size={20} /></span></div>
        <div className="property-divider" />
        <div className="property-details"><div><span>Property value</span><strong>{money(asset.valuationInr)}</strong></div><div><span>Price per share</span><strong>{money(asset.valuationInr / asset.cap)}</strong></div></div>
        <div className="allocation"><div><span>Shares available</span><strong>{order ? order.amount.toLocaleString("en-IN") : "0"} / {asset.cap.toLocaleString("en-IN")}</strong></div><div className="bar"><span style={{ width: `${order ? Math.min(100, order.amount / asset.cap * 100) : 0}%` }} /></div></div>
        <button className="button button-dark property-action" disabled={!order || !asset.active} onClick={() => setModal({ type: "buy", asset, order })}>Explore property <ArrowUpRight size={18} /></button>
      </div>
    </article>;
  };

  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav ? "sidebar-open" : ""}`}>
      <div className="sidebar-top"><Logo /><button className="icon-button mobile-close" onClick={() => setMobileNav(false)}><X size={20} /></button></div>
      <div className="workspace-picker"><span className="workspace-logo"><Building2 size={17} /></span><span><strong>Estate workspace</strong><small>Investment dashboard</small></span><ChevronDown size={15} /></div>
      <div className="side-section"><p className="side-caption">WORKSPACE</p>{nav.map(navButton)}</div>
      <div className="side-section"><p className="side-caption">MANAGEMENT</p>{management.map(navButton)}</div>
      <div className="sidebar-bottom"><div className="help-card"><span><CircleHelp size={20} /></span><strong>Need a hand?</strong><p>Learn how tokenized ownership works in this demo.</p><button onClick={() => setModal({ type: "about" })}>How it works <ArrowRight size={15} /></button></div><div className="sidebar-footer"><span className="avatar">EL</span><span><strong>Estate Ledger</strong><small>Demo environment</small></span><MoreHorizontal size={18} /></div></div>
    </aside>
    {mobileNav && <button className="mobile-scrim" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
    <main className="main">
      <header className="topbar"><div className="topbar-left"><button className="icon-button mobile-menu" onClick={() => setMobileNav(true)}><Menu size={22} /></button><span>Workspace</span><span className="breadcrumb-slash">/</span><strong>{[...nav, ...management].find(item => item.id === view)?.label}</strong></div><div className="topbar-right"><StatusPill live={live} />{connected && !validNetwork && <button className="network-warning" onClick={switchToDeployment}>Switch network</button>}<button className="wallet-button" onClick={connect}><Wallet size={17} />{connected ? short(wallet.address) : "Connect wallet"}</button></div></header>
      <div className="page-body">
        {notice && <div className="notice"><span>{notice}</span><button onClick={() => setNotice("")}><X size={17} /></button></div>}
        {view === "overview" && <>
          <div className="page-heading"><div><p className="eyebrow">WELCOME TO ESTATE LEDGER</p><h1>Real estate, within reach<span className="accent-dot">.</span></h1><p className="heading-sub">Explore fractional property ownership through a transparent, on-chain demo.</p></div><button className="button button-outline" onClick={() => setView("marketplace")}>Browse properties <ArrowUpRight size={17} /></button></div>
          <section className="hero"><div className="hero-copy"><span className="hero-kicker"><span /> A NEW WAY TO OWN</span><h2>Own a piece of<br /><em>something bigger.</em></h2><p>Discover curated real estate assets, purchase fractional shares, and track your ownership in one place.</p><button className="button button-light" onClick={() => setView("marketplace")}>Explore marketplace <ArrowRight size={18} /></button><div className="hero-foot"><span><ShieldCheck size={16} /> Verified wallets</span><span><BadgeCheck size={16} /> On-chain settlement</span></div></div><div className="hero-image"><img src="/property.svg" alt="Sunrise Residency apartment illustration" /><span className="hero-image-label"><Building2 size={16} /> FEATURED PROPERTY <ArrowUpRight size={15} /></span></div></section>
          <section className="metrics-grid"><Metric icon={Building2} label="Listed properties" value={activeAssets.length.toString().padStart(2, "0")} note="Curated real estate assets" /><Metric icon={Coins} label="Total shares" value={platform.assets.reduce((sum, asset) => sum + asset.cap, 0).toLocaleString("en-IN")} note="Across listed properties" /><Metric icon={TrendingUp} label="Available allocation" value={`${percent(featuredOrder?.amount || 0, primary.cap)}%`} note="In featured listing" /><Metric icon={Wallet} label="Your portfolio value" value={money(totalValue)} note={connected ? "Illustrative property value" : "Connect wallet to view"} dark /></section>
          <div className="section-heading"><div><p className="eyebrow">DISCOVER OPPORTUNITIES</p><h2>Featured property</h2></div><button className="text-link" onClick={() => setView("marketplace")}>View marketplace <ArrowUpRight size={17} /></button></div>
          <div className="featured-layout">{propertyCard(primary)}<div className="insight-panel"><span className="insight-icon"><ShieldCheck size={23} /></span><p className="eyebrow">BUILT FOR CLARITY</p><h3>Every share has a story.</h3><p>Property details, token supply, eligibility, and settlement are visible before you transact.</p><div className="insight-lines"><div><span>01</span> Browse a property</div><div><span>02</span> Verify your wallet</div><div><span>03</span> Settle on-chain</div></div><button onClick={() => setView("verification")}>How verification works <ArrowRight size={16} /></button></div></div>
        </>}
        {view === "marketplace" && <><div className="page-heading"><div><p className="eyebrow">THE MARKETPLACE</p><h1>Explore properties<span className="accent-dot">.</span></h1><p className="heading-sub">Browse fractional ownership opportunities available in this demo.</p></div><span className="count-chip">{activeAssets.length} properties</span></div><div className="market-toolbar"><span><Search size={18} /> Curated real estate assets</span><span>All properties <ChevronDown size={16} /></span></div><div className="property-grid">{platform.assets.map(propertyCard)}</div><p className="disclaimer">Illustrative tokenization model. Property shares in this demo do not confer legal ownership or represent an investment offering.</p></>}
        {view === "portfolio" && <><div className="page-heading"><div><p className="eyebrow">YOUR OWNERSHIP</p><h1>My portfolio<span className="accent-dot">.</span></h1><p className="heading-sub">A clear view of your property shares and wallet activity.</p></div>{connected && <span className="address-chip"><span className="tiny-dot" />{short(wallet.address)}</span>}</div><div className="portfolio-overview"><div><p>Estimated share value</p><strong>{money(totalValue)}</strong><span>Based on illustrative property valuations · Wallet: {Number(platform.balanceEth).toFixed(4)} ETH</span></div><div className="portfolio-donut" style={{ "--progress": `${primary.cap ? primary.balance / primary.cap * 100 : 0}%` }}><div><strong>{percent(primary.balance, primary.cap)}%</strong><small>of property</small></div></div></div><div className="section-heading"><div><p className="eyebrow">HOLDINGS</p><h2>Your property shares</h2></div></div>{!connected ? <Empty icon={Wallet} title="Connect your wallet">Your holdings will appear here after you connect MetaMask.</Empty> : !ownedAssets.length ? <Empty icon={Coins} title="No shares yet">Explore the marketplace to find your first property listing.</Empty> : <div className="holdings-list">{ownedAssets.map(asset => <div className="holding" key={asset.id}><img src="/property.svg" alt="" /><div className="holding-info"><h3>{asset.name}</h3><p>{asset.symbol} · {asset.location}</p></div><div className="holding-stat"><span>Shares owned</span><strong>{asset.balance.toLocaleString("en-IN")}</strong></div><div className="holding-stat"><span>Allocation</span><strong>{percent(asset.balance, asset.cap)}%</strong></div><button className="button button-outline" onClick={() => setModal({ type: "manage", asset })}>Manage <ArrowRight size={16} /></button></div>)}</div>}{myOrders.length > 0 && <div className="open-listings"><div className="section-heading"><div><p className="eyebrow">ACTIVE LISTINGS</p><h2>Your open orders</h2></div></div>{myOrders.map(order => <div className="listing-row" key={order.id}><span>Order #{order.id} · {order.amount} shares</span><button className="button button-outline" disabled={Boolean(busy)} onClick={() => cancelOrder(order)}>Cancel order</button></div>)}</div>}</>}
        {view === "activity" && <><div className="page-heading"><div><p className="eyebrow">ON-CHAIN RECORDS</p><h1>Transactions<span className="accent-dot">.</span></h1><p className="heading-sub">Recent marketplace orders and settlements from the connected chain.</p></div></div>{activity.length ? <div className="table-wrap"><table><thead><tr><th>Transaction</th><th>Hash</th><th>From</th><th>To</th><th>Block</th><th>Gas (ETH)</th><th>Status</th></tr></thead><tbody>{activity.map((item, index) => <tr key={item.hash + index}><td><span className="table-icon">{item.type === "Purchase settled" ? <ArrowDownLeft size={18} /> : <ArrowUpRight size={18} />}</span><span><strong>{item.type}</strong><small>{item.detail}</small></span></td><td>{deployment?.chainId === 11155111 ? <a className="hash-link" href={`https://sepolia.etherscan.io/tx/${item.hash}`} target="_blank" rel="noreferrer"><code>{short(item.hash)}</code><ExternalLink size={12} /></a> : <code>{short(item.hash)}</code>}</td><td><code>{short(item.from)}</code></td><td><code>{short(item.to)}</code></td><td>#{item.block}</td><td>{Number(item.gas).toFixed(6)}</td><td><span className="confirmed"><Check size={13} />{item.status}</span></td></tr>)}</tbody></table></div> : <Empty icon={ArrowLeftRight} title="No transactions yet">{live ? "Marketplace activity will appear here after the first order or settlement." : "Deploy the local contracts to see transaction history."}</Empty>}</>}
        {view === "verification" && <><div className="page-heading"><div><p className="eyebrow">INVESTOR ACCESS</p><h1>Wallet verification<span className="accent-dot">.</span></h1><p className="heading-sub">Only approved wallets can hold and exchange property shares.</p></div></div><div className="verification-grid"><div className="verification-card"><span className="large-icon"><ShieldCheck size={27} /></span><h2>Your wallet status</h2><p>Connect your wallet and submit a signed request. An administrator must review your eligibility outside this demo before approving it on-chain.</p><div className="verification-status"><span>{connected ? short(wallet.address) : "No wallet connected"}</span><strong className={platform.approved ? "green-text" : ""}>{platform.approved ? "Approved on-chain" : requests.some(row => row.wallet?.toLowerCase() === wallet?.address?.toLowerCase()) ? "Request pending" : "Not approved"}</strong></div><button className="button button-dark" disabled={Boolean(busy) || platform.approved} onClick={connected ? requestVerification : connect}>{connected ? "Request verification" : "Connect wallet"} <ArrowRight size={17} /></button></div><div className="process-card"><p className="eyebrow">THE PROCESS</p><h2>Three simple steps</h2><div className="process-step"><span>01</span><div><strong>Connect your wallet</strong><p>Use MetaMask with the configured network.</p></div></div><div className="process-step"><span>02</span><div><strong>Request a review</strong><p>Sign a wallet message. No sensitive documents are collected by this demo.</p></div></div><div className="process-step"><span>03</span><div><strong>Get approved</strong><p>An administrator adds your wallet to the on-chain allowlist.</p></div></div></div></div></>}
        {view === "admin" && <><div className="page-heading"><div><p className="eyebrow">PLATFORM OPERATIONS</p><h1>Admin studio<span className="accent-dot">.</span></h1><p className="heading-sub">Register properties, deploy share tokens, and approve investor wallets.</p></div></div>{!isAdmin ? <Empty icon={ShieldCheck} title="Administrator wallet required">Connect the wallet that deployed the contracts to access these tools.</Empty> : <div className="admin-grid"><section className="admin-card"><div className="card-heading"><span className="large-icon"><Plus size={22} /></span><div><h2>Register property</h2><p>Deploy a share token and add a new asset to the catalog.</p></div></div><form onSubmit={registerAsset} className="admin-form"><label>Property name<input value={assetForm.name} onChange={e => setAssetForm({ ...assetForm, name: e.target.value })} placeholder="e.g. Garden Court" required /></label><div className="form-row"><label>Token symbol<input value={assetForm.symbol} onChange={e => setAssetForm({ ...assetForm, symbol: e.target.value })} placeholder="GARDEN" required /></label><label>Location<input value={assetForm.location} onChange={e => setAssetForm({ ...assetForm, location: e.target.value })} placeholder="Bengaluru" required /></label></div><div className="form-row"><label>Valuation (INR)<input type="number" min="1" value={assetForm.valuation} onChange={e => setAssetForm({ ...assetForm, valuation: e.target.value })} placeholder="10000000" required /></label><label>Total shares<input type="number" min="1" value={assetForm.supply} onChange={e => setAssetForm({ ...assetForm, supply: e.target.value })} placeholder="10000" required /></label></div><div className="form-row"><label>Price per share (ETH)<input type="number" min="0.000000001" step="any" value={assetForm.priceEth} onChange={e => setAssetForm({ ...assetForm, priceEth: e.target.value })} placeholder="0.0001" required /></label><label>Metadata URI<input value={assetForm.metadataURI} onChange={e => setAssetForm({ ...assetForm, metadataURI: e.target.value })} placeholder="ipfs://... or private reference" /></label></div><button className="button button-dark" disabled={Boolean(busy)}>Deploy & register <ArrowRight size={17} /></button></form></section><section className="admin-card"><div className="card-heading"><span className="large-icon"><ShieldCheck size={22} /></span><div><h2>Investor requests</h2><p>Review eligibility off-platform before approving a wallet.</p></div></div>{requests.length ? <div className="request-list">{requests.map(row => <div className="request-row" key={row.wallet}><span className="avatar">{row.wallet.slice(2, 4).toUpperCase()}</span><div><strong>{short(row.wallet)}</strong><small>{new Date(row.createdAt).toLocaleDateString("en-IN")}</small></div><button className="button button-outline" disabled={Boolean(busy) || row.onChainApproved} onClick={() => approveInvestor(row.wallet, true)}>{row.onChainApproved ? "Approved" : "Approve"}</button></div>)}</div> : <p className="muted">No verification requests yet. You can also approve a wallet directly below.</p>}<div className="manual-approve"><label>Wallet address<input id="approve-wallet" placeholder="0x..." /></label><div className="manual-actions"><button className="button button-outline" onClick={() => { const address = document.getElementById("approve-wallet").value; if (!isAddress(address)) return setNotice("Enter a valid wallet address."); approveInvestor(address, true); }}>Approve wallet</button><button className="button button-outline" onClick={() => { const address = document.getElementById("approve-wallet").value; if (!isAddress(address)) return setNotice("Enter a valid wallet address."); approveInvestor(address, false); }}>Remove approval</button></div></div></section></div>}</>}
        <footer className="page-footer"><span>© {new Date().getFullYear()} Estate Ledger · Demo only</span><span>Built for transparent exploration <span className="footer-star">✳</span></span></footer>
      </div>
    </main>
    {modal && <div className="modal-backdrop" onClick={() => setModal(null)}><div className="modal" role="dialog" aria-modal="true" onClick={event => event.stopPropagation()}><button className="modal-close" onClick={() => setModal(null)}><X size={20} /></button>{modal.type === "buy" && <><span className="modal-kicker">PROPERTY DETAILS</span><img className="modal-image" src="/property.svg" alt="" /><h2>{modal.asset.name}</h2><p className="modal-sub"><MapPin size={15} /> {modal.asset.location}</p><div className="modal-facts"><div><span>Total valuation</span><strong>{money(modal.asset.valuationInr)}</strong></div><div><span>One share represents</span><strong>{percent(1, modal.asset.cap)}%</strong></div><div><span>Available order</span><strong>{modal.order.amount.toLocaleString("en-IN")} shares</strong></div><div><span>On-chain price</span><strong>{formatEther(modal.order.priceWei)} ETH/share</strong></div></div>{modal.asset.metadataURI && <p className="metadata-note">Metadata: {modal.asset.metadataURI}</p>}<div className="modal-total"><span>Total to purchase</span><strong>{formatEther(modal.order.priceWei * BigInt(modal.order.amount))} ETH</strong></div><p className="modal-caution">This order sells its full share amount. Your wallet must be approved. {gasEstimate ? `Estimated gas: ${Number(gasEstimate).toFixed(6)} ETH.` : "Gas estimate appears after an approved wallet connects."}</p><button className="button button-dark button-full" disabled={Boolean(busy) || !live} onClick={() => buy(modal.order)}>{busy || (live ? "Buy all shares in order" : "Deploy contracts to buy")} <ArrowRight size={18} /></button></>}{modal.type === "manage" && <><span className="modal-kicker">MANAGE HOLDING</span><h2>{modal.asset.name}</h2><p className="modal-sub">{modal.asset.balance} shares · {percent(modal.asset.balance, modal.asset.cap)}% allocation</p><div className="modal-block"><h3>Create a sell order</h3><p>Escrow shares and list them at the property’s on-chain price.</p><label>Shares to list<input type="number" min="1" max={modal.asset.balance} value={sellAmount} onChange={e => setSellAmount(e.target.value)} placeholder="Number of shares" /></label><button className="button button-dark button-full" disabled={Boolean(busy)} onClick={() => createOrder(modal.asset)}>Approve & list shares <ArrowRight size={17} /></button></div><div className="modal-block"><h3>Transfer shares</h3><p>The recipient must be on the allowlist.</p><label>Recipient wallet<input value={transferForm.to} onChange={e => setTransferForm({ ...transferForm, to: e.target.value })} placeholder="0x..." /></label><label>Share amount<input type="number" min="1" max={modal.asset.balance} value={transferForm.amount} onChange={e => setTransferForm({ ...transferForm, amount: e.target.value })} placeholder="Number of shares" /></label><button className="button button-outline button-full" disabled={Boolean(busy)} onClick={() => transfer(modal.asset)}>Transfer shares <ArrowRight size={17} /></button></div></>}{modal.type === "about" && <><span className="modal-kicker">HOW IT WORKS</span><h2>Property shares on-chain.</h2><p className="modal-sub">This demo shows the mechanics of fractional tokenization using a local Ethereum chain.</p><div className="about-list"><div><span>01</span><p>Admin registers a property and issues a fixed number of indivisible ERC-20 shares.</p></div><div><span>02</span><p>Approved wallets can hold shares. Sellers escrow shares in an order.</p></div><div><span>03</span><p>Buyers pay ETH and receive shares in the same transaction.</p></div></div><p className="modal-caution">Tokens here are illustrative and do not establish legal title, beneficial ownership, or a regulated investment.</p></>}</div></div>}
      {busy && <div className="busy-indicator"><span className="spinner" />{busy}…</div>}
    </div>;
}
export default App;




