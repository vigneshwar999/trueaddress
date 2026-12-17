/*
 * TrueAddress spike: one live Primus Network attestation of a public, keyless source,
 * then verification against the Primus task contract.
 *
 *   node attest-source.cjs <case> <tlsMode> <envFile> <sdkAnchor>
 *     case     : control | circle
 *     tlsMode  : mpctls | proxytls
 *     envFile  : path to a .env holding PRIMUS_SIGNER_PRIVATE_KEY, RPC_URL, CHAIN_ID,
 *                PRIMUS_ALGORITHM_BACKEND, PRIMUS_APP_NAME (values are never printed)
 *     sdkAnchor: a package.json whose node_modules contain @primuslabs/network-core-sdk and ethers v5
 *
 * If Node times out reaching the RPC (seen in WSL), run with
 *   NODE_OPTIONS=--network-family-autoselection-attempt-timeout=3000
 *
 * LIVE: submits one task on the chain in CHAIN_ID and pays its fee. Base Sepolia only.
 */
const fs = require("node:fs");
const { createRequire } = require("node:module");

const [, , which, tlsMode, envFile, sdkAnchor] = process.argv;
if (!which || !tlsMode || !envFile || !sdkAnchor) {
  console.error("usage: node attest-source.cjs <control|circle> <mpctls|proxytls> <envFile> <sdkAnchor>");
  process.exit(2);
}

// Minimal .env reader. Values stay in memory; only names are ever logged.
const env = {};
for (const line of fs.readFileSync(envFile, "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
for (const k of ["PRIMUS_SIGNER_PRIVATE_KEY", "RPC_URL", "CHAIN_ID"]) {
  if (!env[k]) throw new Error(`missing ${k} in env file`);
}
const CHAIN_ID = Number(env.CHAIN_ID);
if (CHAIN_ID !== 84532) throw new Error(`refusing to run on chain ${CHAIN_ID}; this spike is Base Sepolia (84532) only`);

const req = createRequire(sdkAnchor);
const { PrimusNetwork } = req("@primuslabs/network-core-sdk");
const { ethers } = req("ethers");

const CASES = {
  // Small keyless JSON: Gate's public USDT currency record (status + contract per chain).
  control: {
    request: { url: "https://api.gateio.ws/api/v4/spot/currencies/USDT", method: "GET", header: {}, body: "" },
    resolves: [
      { keyName: "currency", parsePath: "$.currency" },
      { keyName: "chain0_name", parsePath: "$.chains[0].name" },
      { keyName: "chain0_addr", parsePath: "$.chains[0].addr" },
    ],
    expect: "0xdAC17F958D2ee523a2206206994597C13D831ec7",
  },
  // Target: Circle's own USDC address page; one table row holds the chain name AND the address.
  circle: {
    request: {
      url: "https://developers.circle.com/stablecoins/usdc-contract-addresses",
      method: "GET",
      header: {},
      body: "",
    },
    resolves: [
      {
        keyName: "usdc_base_row",
        parseType: "html",
        // Primus's native parser rejected "(//table)[1]//tr[td[1][normalize-space()='Base']]" (30005).
        // Simple id-anchored, index-only path, checked locally to select exactly the Base row.
        parsePath: "//*[@id='content']/div[2]/div[1]/div[1]/div[1]/table[1]/tbody[1]/tr[6]",
      },
    ],
    expect: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
  },
  // Same page, row picked by its label instead of its position (only tr[6] -> tr[td='Base'] changed).
  "circle-label": {
    request: {
      url: "https://developers.circle.com/stablecoins/usdc-contract-addresses",
      method: "GET",
      header: {},
      body: "",
    },
    resolves: [
      {
        keyName: "usdc_base_row",
        parseType: "html",
        parsePath: "//*[@id='content']/div[2]/div[1]/div[1]/div[1]/table[1]/tbody[1]/tr[td='Base']",
      },
    ],
    expect: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913",
    expectFirstCell: "Base",
  },
};

const FEE_ABI = [
  "function queryLatestFeeInfo(uint8 tokenSymbol) view returns (tuple(uint256 primusFee, uint256 attestorFee, uint64 settedAt))",
];
const TASK_ABI_VERIFY = require("../packages/core/abi/taskAbi.json");

// Any id from packages/core/sources.json also works as a case. The real data must then equal
// the prediction in test/fixtures/predicted-data.json byte for byte.
const SOURCES = require("../packages/core/sources.json").sources;
const PREDICTED = require("../packages/core/test/fixtures/predicted-data.json");
for (const s of SOURCES) {
  if (CASES[s.id]) continue;
  CASES[s.id] = {
    request: { url: s.url, method: "GET", header: {}, body: "" },
    resolves: [{ keyName: s.keyName, parseType: "html", parsePath: s.parsePath }],
    expect: PREDICTED[s.id].address,
    expectFirstCell: s.chainLabel,
    expectData: PREDICTED[s.id].data,
  };
}

async function main() {
  const c = CASES[which];
  if (!c) throw new Error(`unknown case ${which}`);
  const t0 = Date.now();
  const provider = new ethers.providers.JsonRpcProvider(env.RPC_URL, CHAIN_ID);
  const wallet = new ethers.Wallet(env.PRIMUS_SIGNER_PRIVATE_KEY, provider);
  const { SUPPORTEDCHAINIDSMAP } = req("@primuslabs/network-core-sdk/dist/config/constants.js");
  const taskAddr = SUPPORTEDCHAINIDSMAP[CHAIN_ID].taskContractAddress;
  const feeInfo = await new ethers.Contract(taskAddr, FEE_ABI, provider).queryLatestFeeInfo(0);
  const before = await wallet.getBalance();
  console.log(`[spike] case=${which} tls=${tlsMode} signer=${wallet.address}`);
  console.log(`[spike] balance ${ethers.utils.formatEther(before)} ETH, task fee ${ethers.utils.formatEther(feeInfo.primusFee.add(feeInfo.attestorFee))} ETH`);

  const primus = new PrimusNetwork();
  await primus.init(wallet, CHAIN_ID, env.PRIMUS_ALGORITHM_BACKEND || "native", env.PRIMUS_APP_NAME || "trueaddress-spike");
  const task = await primus.submitTask({ address: wallet.address });
  console.log(`[spike] task ${task.taskId} submitted in ${task.taskTxHash} (${Date.now() - t0} ms)`);

  const t1 = Date.now();
  const raw = await primus.attest(
    {
      address: wallet.address,
      ...task,
      requests: [c.request],
      responseResolves: [c.resolves],
      attMode: { algorithmType: tlsMode, resultType: "plain" },
    },
    180000,
  );
  const first = raw && raw[0];
  if (!first) throw new Error("attest() returned no results");
  console.log(`[spike] attested in ${Date.now() - t1} ms by ${first.attestor}; report tx ${first.reportTxHash}`);
  console.log(`[spike] data: ${first.attestation.data.slice(0, 600)}`);
  const hasExpected = first.attestation.data.toLowerCase().includes(c.expect.toLowerCase());
  console.log(`[spike] data contains expected address ${c.expect}: ${hasExpected}`);
  let labelOk = true;
  if (c.expectFirstCell) {
    const row = Object.values(JSON.parse(first.attestation.data))[0] || "";
    const m = row.match(/^<tr[^>]*>\s*<td[^>]*>([^<]*)<\/td>/);
    labelOk = !!m && m[1].trim() === c.expectFirstCell;
    console.log(`[spike] first cell = ${m ? JSON.stringify(m[1]) : "<none>"}, exactly "${c.expectFirstCell}": ${labelOk}`);
  }

  let predictedOk = true;
  if (c.expectData) {
    predictedOk = first.attestation.data === c.expectData;
    console.log(`[spike] data equals prediction byte for byte: ${predictedOk}`);
  }

  // Verification 1: SDK polls the task contract for the result and checks it.
  const results = await primus.verifyAndPollTaskResult({ taskId: task.taskId, reportTxHash: first.reportTxHash, timeoutMs: 120000 });
  const onchain = results.find((r) => r.attestor.toLowerCase() === first.attestor.toLowerCase());
  const sameData = !!onchain && onchain.attestation.data === first.attestation.data;
  console.log(`[spike] verifyAndPollTaskResult: onchain result found=${!!onchain}, data matches=${sameData}`);

  // Verification 2: the task contract's own verifyTaskResult view on what queryTask returns.
  const tc = new ethers.Contract(taskAddr, TASK_ABI_VERIFY.abi || TASK_ABI_VERIFY, provider);
  const info = await tc.queryTask(task.taskId);
  let viewOk = false;
  try {
    await tc.verifyTaskResult(info.taskResults[0]);
    viewOk = true;
  } catch (e) {
    viewOk = false;
  }
  console.log(`[spike] verifyTaskResult(view) accepted: ${viewOk}; taskStatus=${info.taskStatus}`);

  const after = await wallet.getBalance();
  console.log(`[spike] spent ${ethers.utils.formatEther(before.sub(after))} ETH, total ${Date.now() - t0} ms`);
  console.log(`[spike] JSON ${JSON.stringify({ case: which, taskId: task.taskId, reportTx: first.reportTxHash, attestor: first.attestor, timestamp: Number(first.attestation.timestamp) })}`);
  console.log(`[spike] RESULT ${hasExpected && labelOk && predictedOk && sameData && viewOk ? "PASS" : "FAIL"}`);
}

main().then(
  () => process.exit(0),
  (e) => {
    const msg = (e && (e.message || JSON.stringify(e))) || String(e);
    console.error(`[spike] ERROR ${msg}`.split(env.PRIMUS_SIGNER_PRIVATE_KEY).join("***"));
    if (e && e.code) console.error(`[spike] code ${e.code}`);
    process.exit(1);
  },
);
