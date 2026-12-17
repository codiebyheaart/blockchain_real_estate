# Estate Ledger

A local demo of fractional real estate tokenization. It includes a React marketplace and dashboards, an Express API for wallet verification requests, and six independently named Solidity contracts. The contract filenames and code are original to this project.

The featured **Sunrise Residency** property has an illustrative INR 1,00,00,000 valuation, 10,000 indivisible shares, and an illustrative INR 1,000 valuation per share. On-chain orders use **test ETH** because the local chain has no INR payment token or exchange rate. The seeded order lists 2,500 shares (25% of the property) for 0.0001 ETH per share. These numbers are examples, not an investment offer or an enforceable property interest.

## Requirements

- Node.js 20 or newer and npm
- MetaMask for wallet transactions
- MongoDB only if you want persistent verification requests. Without `MONGODB_URI`, the API uses memory storage.

## Start the demo

From the repository root:

```bash
npm install
npm run chain
```

Keep that terminal running. In a second terminal:

```bash
npm run deploy:local
```

In a third terminal:

```bash
npm run dev
```

Open **http://localhost:5173**. The Vite server proxies `/api` to the Express API on port 4000. Without the chain deployment, the UI shows a read-only preview.

Add a MetaMask network with RPC URL `http://127.0.0.1:8545`, chain ID `31337`, and currency symbol `ETH`. The UI can add/switch this network for you. Import one of the **disposable Hardhat account private keys printed by `npm run chain`**. The first account is the admin and seller; the second is the preapproved demo buyer. Never use a real wallet key on a local Hardhat node.

The local deployment script writes `client/public/deployment.json` and a token deployment artifact used by the Admin studio. Those files are generated and ignored by Git. If you restart the Hardhat node, rerun `npm run deploy:local` so the addresses match the fresh chain.

## What works

- Marketplace: reads registered properties and open orders from `PropertyCatalog` and `ShareExchange`.
- Investor portfolio: reads connected wallet balances, ownership allocation, and ETH balance.
- Verification: wallet signs a request; the API stores the wallet address and pending status. The admin reviews eligibility outside this demo and approves the wallet on-chain. No identity documents are collected.
- Purchase: approved buyer settles an entire order in one transaction. The exchange escrows shares and transfers test ETH to the seller atomically.
- Resale and transfers: a share holder can approve and list shares, or send shares to another approved wallet.
- Transactions: shows recent order, settlement, and cancellation events, including transaction hash, block, gas, and status.
- Admin studio: deploys a new compliant share token from its compiled artifact, mints its capped supply, registers the property, and approves investor wallets.
- Contract tests: cover settlement, payment and eligibility checks, access roles, supply cap, pause, and cancellation.

## Commands

```bash
npm test
npm run build
npm run compile -w chain
npm run deploy:sepolia -w chain
```

For Sepolia, copy `.env.example` to `.env` and set `SEPOLIA_RPC_URL` and `DEPLOYER_PRIVATE_KEY`. The deployment script creates a sample property and order. You need Sepolia ETH for deployment and purchases. Keep private keys out of source control.

## Architecture

| Layer | Implementation |
| --- | --- |
| Frontend | React, Vite, Tailwind CSS, Ethers.js, MetaMask |
| API | Express, signed wallet verification requests |
| Storage | MongoDB via Mongoose, with memory fallback |
| Chain | Solidity, Hardhat, OpenZeppelin, local Hardhat Network or Sepolia |

### Six contracts

| File | Role |
| --- | --- |
| `IPropertyShare.sol` | Share token interface |
| `PropertyShareToken.sol` | Capped, indivisible ERC-20 token with mint role |
| `InvestorAllowlist.sol` | Admin-managed eligible wallets |
| `CompliantPropertyShare.sol` | Allowlist- and pause-enforced share token |
| `PropertyCatalog.sol` | On-chain property registry |
| `ShareExchange.sol` | Escrowed, atomic ETH/share settlement |

The exchange contract itself must be on the allowlist because it temporarily holds escrowed shares; the deployment script does this. Each property has its own token contract. Admin studio creates new tokens, but listing those shares is a separate action from the portfolio.

## Demo boundaries

This code is for learning and demonstration. It has no legal property-title integration, formal KYC workflow, external oracle for INR/ETH pricing, production document storage, audited contracts, or regulated investment controls. MongoDB contains only wallet addresses and request timestamps; sensitive documents should be handled by an appropriate private service. Do not deploy this as a real investment platform without legal review, independent contract audits, and a production security design.
