# TrueAddress research notes

## The problem

People copy the wrong address. Address poisoning sends a look-alike address into your
history, and fake token contracts copy a real token's name. A wallet cannot tell you
whether `0x8335…2913` really is "USDC on Base" according to Circle. Today that check
depends on a list someone else keeps: token lists, explorer labels, scam blacklists.

TrueAddress makes the check come from the project's own website. A Primus zkTLS
attestation proves that a given HTTPS page (for example Circle's USDC address page)
showed a given address for a given chain at a given time. The proof is checked by the
Primus task contract and kept onchain, so anyone can re-check it.

## Nearest existing work (checked 16–17 Dec 2026)

| Work | What it does | Difference |
|---|---|---|
| ERC-7529 (Draft) | Domain owner publishes a DNS TXT record; contract keeps a `domains` list | Needs each project to opt in; trusts DNS |
| ENS DNSSEC import | Domain owner proves a DNS name | Needs the domain owner to act |
| Token lists, explorer labels | Curated lists | Trust the curator, not the project |
| handleseal, handledrop (Primus builders) | Social handle ↔ wallet links | About people's handles, not project contract addresses |

No product that proves contract addresses from a project's own website with zkTLS was
found in these sources (GitHub, web search, Primus builder repos) as of 17 Dec 2026.
That is "none found", not "first ever".

## Spike: live attestations on Base Sepolia, 16 Dec 2026 20:05–20:42 UTC (17 Dec local time)

Script: `spike/attest-source.cjs`. Runs from WSL Ubuntu with the Primus native backend,
`mpctls`, Network Core SDK 0.1.19, task contract `0xC02234058caEaA9416506eABf6Ef3122fCA939E8`.
Pass means all three hold: the attested `data` contains the expected address,
`verifyAndPollTaskResult` finds the onchain result with identical `data`, and the
contract's own `verifyTaskResult` view accepts the result read back with `queryTask`.

| # | Source | Result | Task id | Time | Cost (test ETH) |
|---|---|---|---|---|---|
| 1 | Gate `api/v4/spot/currencies/USDT` (JSON, 3.9 KB, no key) | **PASS**: `chain0_addr` = USDT on Ethereum `0xdAC1…1ec7` | `0xb6ebaae6…7bafa` | 28 s | 0.0000119 |
| 2 | Circle USDC address page (HTML, 220 KB), XPath `(//table)[1]//tr[td[1][normalize-space()='Base']]` | **FAIL**: native parser error 30005 `ParseHtmlError [Find] can not find data by (`; fee paid, no result | `0xd505be6b…0de4a` | 77 s | ~0.00001 (not measured) |
| 3 | Same page, XPath `//*[@id='content']/div[2]/div[1]/div[1]/div[1]/table[1]/tbody[1]/tr[6]` | **PASS**: the whole row, chain name `Base` and address `0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913` | `0xe1737266…9b26c` | 113 s (attest 104 s) | 0.0000119 |

| 4 | Same page, row picked by label: `…/table[1]/tbody[1]/tr[td='Base']` (only `tr[6]` changed) | **INCONCLUSIVE**: native error `10003 PrimusServerNetworkError recv websocket header error` during attestation, 148 s in (later than run 2's parse error at 77 s). Unknown whether the parser reached the path. `queryTask` shows status 0 (INIT) and an empty result entry (zero attestor, no data) | `0x42b21fdf…e1c33` | 149 s | 0.0000118 |

Before run 4, two tries stopped before submitting: ethers `NETWORK_ERROR`, because Node's
IPv4/IPv6 selection timed out (curl from the same WSL worked). Fixed for the run with
`NODE_OPTIONS=--network-family-autoselection-attempt-timeout=3000`. No fee was paid for those
(balance unchanged). A link between that and run 4's 10003 error is not established.

Report transaction for #3: `0x2d113b4d20e9d66f541d9a357d47c443367f8902f68ee01381a9894850bf2923`.
Attestor `0x0de886e31723e64aa72e51977b14475fb66a9f72`.

Read back with `queryTask`: each result stores `request.url` and the parse path
(`responseResolve`), for example
`https://developers.circle.com/stablecoins/usdc-contract-addresses` and the XPath above
with a trailing `?` added by the SDK. So a contract can check which page and which element
a proof came from.

### What this shows

- A large public HTML page (220 KB) can be attested with `mpctls` on the native backend.
- The SDK's HTML parsing returns the raw HTML of the matched element, so one row can carry
  both the label (chain name) and the address. The meaning is in the proof, not added by us.
- The native parser rejected one XPath that the SDK's own JS helper (jsdom) accepts. That one
  expression had both parentheses and `normalize-space()`; the error text stops at `(`, and
  which part caused it was not isolated. An id-anchored path with index steps worked.
  Primus's `web-template-capture` skill recommends that style.

### Not tested yet

- Selecting the row by its label (`tr[td='Base']`) in the native parser. Run 4 failed on a
  network error; whether the parser reached the path is unknown. Until that passes, the registry depends on the
  position path plus the exact label check (rule 3).

- `proxytls` mode on the same page (only `mpctls` was run).
- Other sources: Tether, Aave, Chainlink pages. TLS cipher match only (see below), never attested.
- How often Circle's page layout changes. An index path breaks when rows are added above
  "Base" (`tr[6]`). Needs a check before each attestation and a re-derive step.
- Mainnet Base. All runs were Base Sepolia.
- A MetaMask Snap in the normal (non-Flask) extension. MetaMask docs show a Snap can show
  a warning before a transaction is confirmed
  (https://docs.metamask.io/snaps/features/transaction-insights). Whether a new Snap can be
  installed by ordinary users without MetaMask's allowlist is not confirmed. Plan a web
  "check before you send" page that needs no install; the Snap is an extra.

### TLS cipher match (openssl, not an attestation; 16 Dec, Gate and KuCoin 17 Dec)

Primus supports TLS 1.2 `ECDHE-RSA-AES128-GCM-SHA256` and `ECDHE-ECDSA-AES128-GCM-SHA256`.
Match: developers.circle.com, tether.to, aave.com, chain.link, docs.base.org, www.binance.com,
docs.arbitrum.io, docs.lido.fi, api.gateio.ws, api.kucoin.com. No match: docs.uniswap.org,
app.uniswap.org.

## Design rules from the spike

1. **Bind the meaning to the proof.** Attest an element that holds both the chain name and
   the address. Never trust a label that only we add.
2. **The registry derives trust onchain.** For each source it pins the allowed URL and parse
   path. A proof whose `request.url` or path differ is rejected. Otherwise anyone could attest
   a different element or page and label it as they like.
3. **Check the label inside the proof.** The working path ends in `tr[6]`. If Circle adds a
   row above Base, the same pinned path returns another chain's row and the proof still
   verifies. So the registry must read the chain name out of the attested row and require an
   exact cell match (`Base`, not a substring, so `Base Sepolia` cannot pass as `Base`).
   Pinning URL and path is not enough on its own.
4. **Results are dated.** A proof says what the page showed at that time. Show its age.

## Registry (built 17 Dec 2026; deployed the same day, see below)

`contracts/src/TrueAddressRegistry.sol` applies the rules above: exact URL, key name and stored
parse path pinned per source; the proven data must equal a pinned row template (which holds the
label cell) with the address filled in; proofs only move forward in time. Only tasks from our
wallet count, because headers read back empty. Tested against the real run 3 task by a fork test.

## More rows: five USDC addresses, 17 Dec 2026 11:47–12:06 UTC

Same page, one row per task, `mpctls`, native backend from WSL. Sources were generated by
`spike/gen-sources.cjs` from the saved page with the SDK's own parser; the Base row reproduced
run 3's real data byte for byte first (calibration). Before each run the page was re-fetched and
compared with the saved copy (unchanged every time). Cap set beforehand: 7 paid attempts.

| # | Row (label on page) | Path row | Result | Task id | Attest time | Cost (test ETH) |
|---|---|---|---|---|---|---|
| 5 | Ethereum | `tr[11]` | **PASS** | `0x484c6790…9fd05` | 159 s | 0.0000118 |
| 6 | Arbitrum | `tr[3]` | **PASS** | `0x57830996…15e8a` | 91 s | 0.0000118 |
| 7 | OP Mainnet | `tr[21]` | **PASS** | `0xb314c7ff…d36cf` | 71 s | 0.0000118 |
| 8 | Polygon PoS | `tr[26]` | **PASS** | `0x04b85e10…e25b3` | 119 s | 0.0000118 |
| 9 | Avalanche C-Chain | `tr[5]` | **PASS** | `0x3fab1c59…a17075` | 64 s | 0.0000118 |

Each pass: exact first cell, attested data equal to the prediction byte for byte,
`verifyAndPollTaskResult` data match, `verifyTaskResult` view accepted. Full ids and report
transactions are in `packages/core/proofs.json`. The fork test `test_recordsEveryListedProof`
records all six live proofs into a fresh registry.

Ethereum, OP Mainnet and Polygon PoS rows hold the address twice in different letter case
(lowercase in the explorer link, checksummed in `<code>`). Their templates keep the lowercase
link copy as fixed text and fill only the `<code>` copy. If Circle changes one of those
addresses, the proof stops matching until the source is re-pinned (fails safe).

The mapping of each page label to a chain id (Ethereum 1, Arbitrum 42161, OP Mainnet 10,
Polygon PoS 137, Avalanche C-Chain 43114) is our config, not part of the proof.

Total paid so far: 9 runs, about 0.000107 test ETH; 7 passes, 1 XPath error, 1 network error.

Row-order risk: Circle's table is roughly alphabetical (38 rows on 17 Dec). A new chain added
above a pinned row shifts its `tr[n]`. The proof then holds a different row, so the exact label
and template no longer match and the source fails safe. Recovering needs a re-pin, and the
registry cannot edit a source's path, so that means adding a new source and deactivating the old.

## Registry deploy, 17 Dec 2026 12:24 UTC (partial) and an overspend

`TrueAddressRegistry` is deployed on Base Sepolia at `0x158c5bF9113e0bb065f9Cc78177a4bEA51dD4477`
(tx `0x34b973a8…77b8bb`, block 72941886, commit `4ffcdcf`, solc 0.8.24, optimizer, via IR).
Owner and Primus submitter: `0x45B8…71cd`, a hot testnet key shared with the ReserveWatch worker.
Five sources were added (Base, Ethereum, Arbitrum, OP Mainnet, Polygon PoS). Avalanche's source
and all six proof records are **not** on chain yet. Details in `contracts/deployments/base-sepolia.json`.

**Overspend.** The dry run priced gas at the node's 0.006 gwei and estimated 0.000052 test ETH
(cap 0.0003). The sends set no fees, so ethers v5 applied its default 1.5 gwei priority fee: every
transaction paid 1.505 gwei, about 250x the base fee. Six transactions cost **0.00766 test ETH**,
about 25x the cap; the cap only checked the estimate, never real spend. The wallet fell from
0.00820 to 0.000538 test ETH, about a day and a half of ReserveWatch's hourly runs. It was
topped up at about 12:33 UTC; no hourly run fell in the low-balance window (12:24–12:33). The resume attempt
then failed at gas estimation (wallet could not cover the 1.5 gwei price) and sent nothing
(nonce unchanged at 256).

Fix in `spike/deploy-registry.cjs`: an explicit legacy `gasPrice` from the node on every
transaction (as the Primus SDK does), a refusal above 0.1 gwei, and the cap enforced on the real
balance before and after each transaction. Remaining work (1 source, 6 records) is about
3.6M gas, about 0.000022 test ETH at 0.006 gwei.

Project spend so far: about 0.0078 test ETH (9 attestation runs about 0.000107, deploy 0.00766).

**Setup finished, 17 Dec 2026 12:34 UTC**, after the wallet was topped up to 0.1005 test ETH.
The fixed script added the Avalanche source and recorded all six proofs: 7 transactions, all at
0.006 gwei, **0.000016 test ETH** in total (estimate 0.000022, real-spend cap 0.0002). Record
transactions used about 336–340k gas each. `packages/core/test/registry.live.test.ts` reads the
deployed registry: owner, submitter and Primus task address as expected; all six sources equal
`sources.json`; all six addresses found with the right task ids; a look-alike and a wrong chain id
not found; deployed code equals the build (immutable slots checked, then masked).

**Source verified on Blockscout, 17 Dec 2026**: full match (`is_fully_verified: true`), solc
v0.8.24+commit.e11b9ed9, optimizer 200 runs, via IR, cancun, constructor args the Primus task
contract and our submitter. Submitted with `forge verify-contract --verifier blockscout`; the
payload held only `src/TrueAddressRegistry.sol` and `src/IPrimusNetworkTask.sol`. Basescan still
shows it unverified (it needs an account key; not done). Blockscout reports licence "none"
although the files carry an `SPDX-License-Identifier: MIT` header; the repo has no LICENSE file.

