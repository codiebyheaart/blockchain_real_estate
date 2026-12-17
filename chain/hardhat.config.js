require("@nomicfoundation/hardhat-toolbox");
require("dotenv").config({ path: "../.env" });

const { SEPOLIA_RPC_URL, DEPLOYER_PRIVATE_KEY } = process.env;
module.exports = {
  solidity: {
    version: "0.8.24",
    settings: { optimizer: { enabled: true, runs: 200 } }
  },
  networks: {
    localhost: { url: "http://127.0.0.1:8545" },
    sepolia: {
      url: SEPOLIA_RPC_URL || "https://ethereum-sepolia-rpc.publicnode.com",
      accounts: DEPLOYER_PRIVATE_KEY ? [DEPLOYER_PRIVATE_KEY] : []
    }
  }
};
