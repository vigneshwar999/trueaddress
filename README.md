# TrueAddress

Check a crypto address against the project's own website, with a proof anyone can re-check.

People lose funds by copying a look-alike address or a fake token contract. TrueAddress
uses Primus zkTLS attestations to prove that an official page, for example Circle's USDC
address page, showed a given address for a given chain. The proof is checked by the Primus
task contract and kept onchain.

## Status (17 Dec 2026; proofs made 16 Dec 20:10 UTC and 17 Dec 11:47–12:06 UTC)

| Part | State |
|---|---|
| Live attestations of Circle's USDC page on Base Sepolia | 6 rows proven: Base, Ethereum, Arbitrum, OP Mainnet, Polygon PoS, Avalanche C-Chain (see `docs/RESEARCH.md`) |
| Live attestation of a keyless JSON source (Gate) | Works: 1 run |
| Registry contract | Built and tested (26 Foundry tests: 20 unit, 6 fork tests). Deployed on Base Sepolia at `0x158c5bF9113e0bb065f9Cc78177a4bEA51dD4477` with all 6 sources and 6 proofs recorded; checked by a live read-only test. Owner is a hot testnet key. Source verified on [Blockscout](https://base-sepolia.blockscout.com/address/0x158c5bf9113e0bb065f9cc78177a4bea51dd4477) (full match) |
| Shared checker (`packages/core`) | Built: same checks off chain, look-alike detection, verdicts; 32 tests (5 read Base Sepolia; `OFFLINE=1` skips them) |
| Web page "Is this the real token contract?" (`apps/web`) | Built: static site, re-checks each proof live in the browser; five answers (match, wrong network, look-alike, not listed, invalid); not deployed |
| MetaMask Snap | Not built; install rules not confirmed |

Testnet only. Nothing here is on mainnet.

## Run it

```bash
pnpm install
pnpm test                 # checker tests (one reads Base Sepolia; OFFLINE=1 skips it)
pnpm contracts:test       # Foundry: unit tests + read-only fork tests
pnpm --filter @trueaddress/web dev   # http://localhost:3100
```

A match means the token's contract address, as the issuer's page lists it. It is not an
address to send funds to, and not a statement that a token is safe.

## Licence

MIT, see `LICENSE`. Exceptions: `packages/core/abi/*.json` are copied from Primus's
`@primuslabs/network-core-sdk` (see `packages/core/abi/README.md`) and are not covered by this licence;
`contracts/lib/forge-std` is a submodule under its own licence; the snippets of Circle's page in
`packages/core/sources.json` and the test fixtures are facts about that page, not code of this repo.

## Not affiliated

Built on the Primus Network (https://primuslabs.xyz). Not made or endorsed by Primus Labs,
Circle, or any project whose page is attested.
