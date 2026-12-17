const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const { verifyMessage, isAddress, getAddress } = require("ethers");
const path = require("path");
require("dotenv").config({ path: path.resolve(__dirname, "../.env") });

const app = express();
app.use(cors({ origin: process.env.CLIENT_ORIGIN || "http://localhost:5173" }));
app.use(express.json({ limit: "16kb" }));

const requestSchema = new mongoose.Schema({
  wallet: { type: String, unique: true, required: true },
  status: { type: String, default: "pending" },
  createdAt: { type: Date, default: Date.now }
});
const Request = mongoose.model("VerificationRequest", requestSchema);
const memory = new Map();
const useMongo = Boolean(process.env.MONGODB_URI);

function sanitize(row) {
  return { wallet: row.wallet, status: row.status, createdAt: row.createdAt };
}
async function upsert(wallet) {
  if (useMongo) {
    const row = await Request.findOneAndUpdate(
      { wallet }, { $setOnInsert: { wallet, status: "pending" } },
      { upsert: true, new: true }
    );
    return sanitize(row);
  }
  if (!memory.has(wallet)) memory.set(wallet, { wallet, status: "pending", createdAt: new Date() });
  return memory.get(wallet);
}
async function list() {
  return useMongo ? (await Request.find().sort({ createdAt: -1 }).lean()).map(sanitize)
    : [...memory.values()].reverse();
}

app.get("/api/health", (_req, res) => res.json({ ok: true, storage: useMongo ? "mongodb" : "memory" }));
app.get("/api/verification", async (_req, res, next) => {
  try { res.json(await list()); } catch (error) { next(error); }
});
app.get("/api/verification/:wallet", async (req, res, next) => {
  try {
    if (!isAddress(req.params.wallet)) return res.status(400).json({ error: "Invalid wallet" });
    const wallet = getAddress(req.params.wallet);
    const row = useMongo ? await Request.findOne({ wallet }).lean() : memory.get(wallet);
    res.json(row ? sanitize(row) : { wallet, status: "not_requested" });
  } catch (error) { next(error); }
});
app.post("/api/verification", async (req, res, next) => {
  try {
    const { wallet, signature } = req.body;
    if (!isAddress(wallet) || typeof signature !== "string") {
      return res.status(400).json({ error: "Wallet and signature are required" });
    }
    const normalized = getAddress(wallet);
    const recovered = verifyMessage(`Estate Ledger verification request: ${normalized}`, signature);
    if (recovered !== normalized) return res.status(403).json({ error: "Signature mismatch" });
    res.status(201).json(await upsert(normalized));
  } catch (error) { next(error); }
});
app.use((error, _req, res, _next) => {
  console.error(error);
  res.status(500).json({ error: "Request failed" });
});

const port = Number(process.env.PORT || 4000);
(async () => {
  if (useMongo) await mongoose.connect(process.env.MONGODB_URI);
  app.listen(port, () => console.log(`Estate Ledger API listening on http://localhost:${port}`));
})().catch(error => { console.error(error); process.exitCode = 1; });
