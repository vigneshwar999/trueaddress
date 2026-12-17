/*
 * Builds packages/core/sources.json entries for rows of Circle's USDC address page.
 * Predicts attestation.data exactly as Primus returned it for the Base row (run 3):
 *   JSON.stringify({ [keyName]: <raw row HTML> })
 * using the SDK's own getRawHtmlByXPath, then turns it into a template by splitting on the
 * address string shown in the row's <code> cell. Other copies of the address in another letter
 * case (the explorer link) stay as fixed text.
 *
 *   node gen-sources.cjs <pageHtmlFile> <sdkAnchor package.json> [--check-only]
 *
 * Reads the network nowhere. Refuses to write if the Base row no longer predicts run 3's data.
 */
const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");

const [, , htmlFile, sdkAnchor, flag] = process.argv;
if (!htmlFile || !sdkAnchor) {
  console.error("usage: node gen-sources.cjs <pageHtmlFile> <sdkAnchor> [--check-only]");
  process.exit(2);
}
const req = createRequire(sdkAnchor);
const sdkDist = path.dirname(req.resolve("@primuslabs/network-core-sdk"));
const { getRawHtmlByXPath } = require(path.join(sdkDist, "utils.js"));
const html = fs.readFileSync(htmlFile, "utf8");

const URL_ = "https://developers.circle.com/stablecoins/usdc-contract-addresses";
const BASE_PATH = "//*[@id='content']/div[2]/div[1]/div[1]/div[1]/table[1]/tbody[1]/tr[";

// label on the page, row number, our chain id mapping (not proven), short id
const ROWS = [
  { label: "Base", tr: 6, chainId: 8453, slug: "base" },
  { label: "Ethereum", tr: 11, chainId: 1, slug: "ethereum" },
  { label: "Arbitrum", tr: 3, chainId: 42161, slug: "arbitrum" },
  { label: "OP Mainnet", tr: 21, chainId: 10, slug: "op" },
  { label: "Polygon PoS", tr: 26, chainId: 137, slug: "polygon" },
  { label: "Avalanche C-Chain", tr: 5, chainId: 43114, slug: "avalanche" },
];

const repo = path.join(__dirname, "..");
const fixture = require(path.join(repo, "packages/core/test/fixtures/circle-base-task.json"));

const sources = ROWS.map((r) => {
  const parsePath = `${BASE_PATH}${r.tr}]`;
  const raw = getRawHtmlByXPath(html, parsePath);
  if (!raw) throw new Error(`${r.label}: no row at ${parsePath}`);
  const cell = raw.match(/^<tr[^>]*>\s*<td[^>]*>([^<]*)<\/td>/);
  if (!cell || cell[1].trim() !== r.label) throw new Error(`${r.label}: row ${r.tr} first cell is ${cell && cell[1]}`);
  const code = raw.match(/<code>(0x[0-9a-fA-F]{40})<\/code>/g);
  if (!code || code.length !== 1) throw new Error(`${r.label}: expected exactly one <code> address`);
  const address = code[0].slice(6, 48);
  const keyName = `usdc_${r.slug}_row`;
  const data = JSON.stringify({ [keyName]: raw });
  const template = data.split(address);
  if (template.length < 2) throw new Error(`${r.label}: address not in data`);
  return {
    id: `circle-usdc-${r.slug}`,
    issuer: "Circle",
    asset: "USDC",
    chainLabel: r.label,
    chainId: r.chainId,
    url: URL_,
    keyName,
    parsePath,
    parsePathOnchain: `${parsePath}?`,
    template,
    note: "attestation.data must equal template.join(address). The address string is exactly as the page shows it in the <code> cell.",
    _predicted: { address, data },
  };
});

// Calibration: the Base row must reproduce run 3's real data byte for byte.
const base = sources[0];
if (base._predicted.data !== fixture.data) {
  console.error("CALIBRATION FAILED: predicted Base data differs from run 3's real data. Not writing.");
  process.exit(1);
}
console.log("calibration ok: Base row predicts run 3's data exactly");
for (const s of sources) {
  console.log(`${s.id.padEnd(22)} tr=${s.parsePath.match(/tr\[(\d+)\]/)[1].padStart(2)} gaps=${s.template.length - 1} ${s._predicted.address}`);
}
if (flag === "--check-only") process.exit(0);

const predictions = Object.fromEntries(sources.map((s) => [s.id, s._predicted]));
for (const s of sources) delete s._predicted;
fs.writeFileSync(path.join(repo, "packages/core/sources.json"), JSON.stringify({ sources }, null, 2) + "\n");
fs.writeFileSync(path.join(repo, "packages/core/test/fixtures/predicted-data.json"), JSON.stringify(predictions, null, 2) + "\n");
console.log("wrote packages/core/sources.json and test/fixtures/predicted-data.json");
