# TrueAddress

**Is this the real token contract?** Paste an address and check it against the issuer's own website, with a [Primus](https://primuslabs.xyz) zkTLS proof anyone can check again.

**[Open the live site](https://trueaddress-web.vercel.app)** · Free, no wallet connection. Runs on the Base Sepolia test network.

![TrueAddress: a USDC address that matches Circle's own page](docs/images/1-cover.png)

## Why it is needed

Fake tokens copy a real token's name, and copycat addresses copy the first and last characters of a real one. Today you trust someone's list. The issuer's own website is the real source, but a wallet or a contract can't read a website, and a screenshot proves nothing.

![A copycat address with one character changed, and the warning it gets](docs/images/2-lookalike.png)

## What it tells you

![The five answers: matches, wrong network, looks like it, not in our list, not an address](docs/images/3-answers.png)

A match means the issuer's page showed this address for that network when it was proven. It does **not** mean a token is safe, and a token contract is not an address to send money to.

## How it works

![Prove the page, keep it on chain, check it again](docs/images/4-how-it-works.png)

<details>
<summary><b>The three steps in detail</b></summary>

1. **Prove the page.** A Primus attestor fetches the issuer's page over TLS (for example Circle's
   [USDC address page](https://developers.circle.com/stablecoins/usdc-contract-addresses)) and
   proves one table row: the network name and the address, exactly as the page shows them.
2. **Check it on chain.** The Primus task contract on Base Sepolia stores the proof, including
   which URL and which part of the page were read. `TrueAddressRegistry` accepts a proof only if
   it is a plain read of the pinned page and row, and its data equals the pinned row template
   with the address filled in. The template contains the page's own label cell ("Base"), so the
   label is part of what was proven.
3. **Re-check in the browser.** The web page reads each proof back from Base Sepolia and runs the
   same checks before it gives one of five answers:
   - **Matches** the issuer's page (with the proof's age)
   - **Right token, wrong network**, showing the proven address for the network you picked
   - **Looks like** a proven token contract but is different (same first and last characters)
   - **Not in our list** (which does not mean fake)
   - **Not a valid address**, including a wrong checksum

</details>

<details>
<summary><b>What a match does and does not mean</b></summary>

- It means the issuer's page showed this address for that network at the time shown. Pages
  change; nothing refreshes the proofs yet, so check the age.
- It does not mean a token is safe, and a token contract is not an address to send funds to.
- Which pages count, and that the label "Base" means chain id 8453, are our choices, not part of
  the proof.
- A match trusts the Primus attestor that made the proof, the Primus task contract, and the
  public RPC the page reads through. The page does not re-check the attestor's signature itself.
- Only proofs submitted by our wallet are accepted, because request headers read back empty from
  the task contract on every task we checked, so it cannot show what a stranger sent. The registry owner is a hot testnet key.

</details>

## What is live

| | |
|---|---|
| Proven addresses | USDC on Base, Ethereum, Arbitrum, OP Mainnet, Polygon PoS and Avalanche C-Chain, from Circle's page. Proofs made 16 Dec 20:10 UTC and 17 Dec 11:47–12:06 UTC |
| Registry | [`0x158c5bF9113e0bb065f9Cc78177a4bEA51dD4477`](https://base-sepolia.blockscout.com/address/0x158c5bf9113e0bb065f9cc78177a4bea51dd4477), source verified on Blockscout (full match), all six proofs recorded |
| Web page | [trueaddress-web.vercel.app](https://trueaddress-web.vercel.app): `apps/web`, a static site with no server and no keys |

The addresses are mainnet token addresses; the proofs and the registry are on a test network.

## What is where

| Folder | What is inside |
|---|---|
| `apps/web/` | The website (Next.js, a static site with no server and no keys) |
| `packages/core/` | The checks: sources, proof checks, look-alike detection and the five answers. 32 tests, 5 of which read Base Sepolia |
| `contracts/` | `TrueAddressRegistry`, which keeps the proven addresses on chain. 20 unit tests and 6 read-only tests on the real proofs |
| `spike/` | The scripts that made the proofs and deployed the registry |
| `docs/RESEARCH.md` | Every live run, pass or fail, with task ids and costs |
| `docs/BUILD_LOG.md` | Feedback on the Primus SDK and docs found while building |
| `docs/images/` | The pictures on this page |

## Run it

```bash
git submodule update --init      # forge-std, for the contracts
pnpm install
pnpm test                        # checker tests; OFFLINE=1 skips the five that read Base Sepolia
pnpm contracts:test              # Foundry unit tests + read-only fork tests
pnpm --filter @trueaddress/web dev   # http://localhost:3100
```

## Not built yet

- Refreshing proofs on a schedule, and more issuers than Circle.
- Showing the registry on the web page as a second check (the page reads the Primus proofs directly).
- A wallet plugin (MetaMask Snap). Whether ordinary MetaMask users can install a new Snap is not confirmed.

<details>
<summary><b>Licence</b></summary>

MIT, see `LICENSE`. Exceptions: `packages/core/abi/*.json` are copied from Primus's
`@primuslabs/network-core-sdk` (see `packages/core/abi/README.md`) and are not covered by this
licence; `contracts/lib/forge-std` is a submodule under its own licence; the snippets of Circle's
page in `packages/core/sources.json` and the test fixtures are facts about that page, not code of
this repo.

</details>

---

Built on the Primus Network. Not made or endorsed by Primus Labs, Circle, or any issuer whose
page is proven.
