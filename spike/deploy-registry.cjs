/*
 * Deploys TrueAddressRegistry to Base Sepolia, adds every source in packages/core/sources.json
 * (in file order) and records every proof in packages/core/proofs.json.
 *
 *   node deploy-registry.cjs <envFile> <sdkAnchor package.json> [--dry-run] [--cap-eth 0.0003]
 *
 * envFile needs PRIMUS_SIGNER_PRIVATE_KEY and RPC_URL (values never printed). The signer becomes
 * the registry owner. Resumable: the address is saved to contracts/deployments/base-sepolia.json
 * as soon as the deploy confirms; a rerun skips sources and proofs already on chain.
 * --dry-run estimates gas and cost and sends nothing. It prices the whole sequence even when
 * resuming, so on a resume it over-estimates (safe side); the real-spend cap still applies.
 */
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const { execSync } = require("node:child_process");

const args = process.argv.slice(2);
const [envFile, sdkAnchor] = args;
const DRY = args.includes("--dry-run");
const capIdx = args.indexOf("--cap-eth");
const CAP_ETH = capIdx >= 0 ? args[capIdx + 1] : "0.0003";
if (!envFile || !sdkAnchor) {
  console.error("usage: node deploy-registry.cjs <envFile> <sdkAnchor> [--dry-run] [--cap-eth N]");
  process.exit(2);
}

const env = {};
for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const KEY = env.PRIMUS_SIGNER_PRIVATE_KEY;
if (!KEY || !env.RPC_URL) throw new Error("env file needs PRIMUS_SIGNER_PRIVATE_KEY and RPC_URL");
const mask = (s) => String(s).split(KEY).join("***").split(KEY.replace(/^0x/, "")).join("***");

const { ethers } = createRequire(sdkAnchor)("ethers");
const repo = path.join(__dirname, "..");
const artifact = require(path.join(repo, "contracts/out/TrueAddressRegistry.sol/TrueAddressRegistry.json"));
const SOURCES = require(path.join(repo, "packages/core/sources.json")).sources;
const PROOFS = require(path.join(repo, "packages/core/proofs.json")).proofs;
const PREDICTED = require(path.join(repo, "packages/core/test/fixtures/predicted-data.json"));
const DEPLOY_FILE = path.join(repo, "contracts/deployments/base-sepolia.json");

const CHAIN_ID = 84532;
const PRIMUS_TASK = "0xC02234058caEaA9416506eABf6Ef3122fCA939E8";
const SUBMITTER = "0x45B8Ee5158294F9663ecD4716Bb06E05CE5271cd";
const ORACLE = "0x420000000000000000000000000000000000000F"; // OP-stack GasPriceOracle
const FORK_TEST_GAS = 8_733_040; // test_recordsEveryListedProof: deploy + 6 addSource + 6 record + reads

async function main() {
  const provider = new ethers.providers.JsonRpcProvider(env.RPC_URL, CHAIN_ID);
  const net = await provider.getNetwork();
  if (net.chainId !== CHAIN_ID) throw new Error(`refusing: chain ${net.chainId} is not Base Sepolia`);
  const wallet = new ethers.Wallet(KEY, provider);
  if (wallet.address !== SUBMITTER) throw new Error(`refusing: signer ${wallet.address} is not the TrueAddress wallet`);
  const before = await wallet.getBalance();
  // Explicit legacy gas price on EVERY transaction. Without it ethers v5 adds a 1.5 gwei
  // priority fee, about 250x what Base Sepolia needs (that bug cost 0.0077 test ETH on 17 Dec).
  const gasPrice = await provider.getGasPrice();
  const FEES = { gasPrice, type: 0 };
  console.log(`[deploy] signer ${wallet.address} balance ${ethers.utils.formatEther(before)} ETH, gas price ${ethers.utils.formatUnits(gasPrice, "gwei")} gwei`);

  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode.object, wallet);
  const deployTx = factory.getDeployTransaction(PRIMUS_TASK, SUBMITTER);
  const deployGas = await provider.estimateGas({ ...deployTx, ...FEES, from: wallet.address });
  const oracle = new ethers.Contract(ORACLE, ["function getL1Fee(bytes) view returns (uint256)"], provider);
  const l1Deploy = await oracle.getL1Fee(deployTx.data);
  // L1 data fee for the other 12 txs: price them at the deploy's per-byte rate on their calldata size.
  const perByte = l1Deploy.div(ethers.utils.hexDataLength(deployTx.data));
  const iface = new ethers.utils.Interface(artifact.abi);
  let otherBytes = 0;
  for (const s of SOURCES) {
    otherBytes += ethers.utils.hexDataLength(
      iface.encodeFunctionData("addSource", [s.issuer, s.asset, s.chainLabel, s.chainId, s.url, s.keyName, s.parsePathOnchain, s.template]),
    );
  }
  for (const p of PROOFS) otherBytes += ethers.utils.hexDataLength(iface.encodeFunctionData("record", [0, p.taskId, PREDICTED[p.sourceId].address]));
  const l1Total = l1Deploy.add(perByte.mul(otherBytes));
  const l2Total = gasPrice.mul(FORK_TEST_GAS);
  const est = l2Total.add(l1Total);
  const estWithMargin = est.mul(2);
  console.log(`[deploy] deploy gas ${deployGas.toString()}; whole sequence ~${FORK_TEST_GAS} gas (fork test)`);
  console.log(`[deploy] estimate: L2 ${ethers.utils.formatEther(l2Total)} + L1 data ${ethers.utils.formatEther(l1Total)} = ${ethers.utils.formatEther(est)} ETH (x2 margin ${ethers.utils.formatEther(estWithMargin)}), cap ${CAP_ETH}`);
  const cap = ethers.utils.parseEther(CAP_ETH);
  if (estWithMargin.gt(cap)) throw new Error("estimate with margin is over the cap; not sending");
  if (gasPrice.gt(ethers.utils.parseUnits("0.1", "gwei"))) throw new Error(`gas price ${ethers.utils.formatUnits(gasPrice, "gwei")} gwei looks wrong for Base Sepolia; not sending`);
  // Cap on REAL spend: checked before and after every transaction.
  const spentOk = async (next) => {
    const spent = before.sub(await wallet.getBalance());
    const worst = next ? next.mul(gasPrice) : ethers.BigNumber.from(0);
    if (spent.add(worst).gt(cap)) throw new Error(`stopping: spent ${ethers.utils.formatEther(spent)} ETH, next tx could reach the cap ${CAP_ETH}`);
  };
  const send = async (label, populate) => {
    const gasLimit = (await populate.estimate()).mul(12).div(10);
    await spentOk(gasLimit);
    const tx = await populate.send({ ...FEES, gasLimit });
    const rc = await tx.wait();
    console.log(`[deploy] ${label} (${rc.transactionHash}, gas ${rc.gasUsed.toString()} at ${ethers.utils.formatUnits(rc.effectiveGasPrice, "gwei")} gwei)`);
    await spentOk(null);
    return rc;
  };
  if (DRY) {
    console.log("[deploy] dry run: nothing sent");
    return;
  }

  // 1. Deploy (or resume).
  let state = fs.existsSync(DEPLOY_FILE) ? JSON.parse(fs.readFileSync(DEPLOY_FILE, "utf8")) : null;
  let reg;
  if (state && state.address) {
    reg = new ethers.Contract(state.address, artifact.abi, wallet);
    console.log(`[deploy] resuming registry ${state.address}`);
  } else {
    await spentOk(deployGas.mul(12).div(10));
    const c = await factory.deploy(PRIMUS_TASK, SUBMITTER, { ...FEES, gasLimit: deployGas.mul(12).div(10) });
    const rc = await c.deployTransaction.wait();
    await spentOk(null);
    const commit = execSync("git rev-parse HEAD", { cwd: repo }).toString().trim();
    state = {
      chainId: CHAIN_ID,
      address: c.address,
      deployTx: rc.transactionHash,
      block: rc.blockNumber,
      owner: wallet.address,
      primusTask: PRIMUS_TASK,
      primusSubmitter: SUBMITTER,
      commit,
      compiler: { solc: "0.8.24", optimizer: true, viaIR: true },
      deployedAt: new Date().toISOString(),
    };
    fs.mkdirSync(path.dirname(DEPLOY_FILE), { recursive: true });
    fs.writeFileSync(DEPLOY_FILE, JSON.stringify(state, null, 2) + "\n");
    reg = c;
    console.log(`[deploy] registry ${c.address} in tx ${rc.transactionHash} (block ${rc.blockNumber})`);
  }

  // 2. Sources, in file order, skipping ones already added.
  const have = (await reg.sourceCount()).toNumber();
  for (let i = have; i < SOURCES.length; i++) {
    const s = SOURCES[i];
    const a = [s.issuer, s.asset, s.chainLabel, s.chainId, s.url, s.keyName, s.parsePathOnchain, s.template];
    await send(`source ${i} ${s.id} added`, { estimate: () => reg.estimateGas.addSource(...a, FEES), send: (o) => reg.addSource(...a, o) });
  }
  for (let i = 0; i < SOURCES.length; i++) {
    const g = await reg.getSource(i);
    if (g.chainLabel !== SOURCES[i].chainLabel || g.parsePath !== SOURCES[i].parsePathOnchain) {
      throw new Error(`on-chain source ${i} differs from sources.json; stopping`);
    }
  }

  // 3. Proofs, skipping used tasks.
  const recorded = [];
  for (const p of PROOFS) {
    const idx = SOURCES.findIndex((s) => s.id === p.sourceId);
    if (await reg.usedTask(p.taskId)) {
      console.log(`[deploy] ${p.sourceId} already recorded`);
      continue;
    }
    const a = [idx, p.taskId, PREDICTED[p.sourceId].address];
    const rc = await send(`${p.sourceId} recorded`, { estimate: () => reg.estimateGas.record(...a, FEES), send: (o) => reg.record(...a, o) });
    recorded.push({ sourceId: p.sourceId, tx: rc.transactionHash });
  }
  state.records = [...(state.records || []), ...recorded];
  fs.writeFileSync(DEPLOY_FILE, JSON.stringify(state, null, 2) + "\n");

  const after = await wallet.getBalance();
  console.log(`[deploy] spent ${ethers.utils.formatEther(before.sub(after))} ETH; balance ${ethers.utils.formatEther(after)}`);
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(`[deploy] ERROR ${mask((e && (e.reason || e.message)) || e)}`);
    process.exit(1);
  },
);
