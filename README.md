# TrueAddress

Check a crypto address against the project's own website, with a proof anyone can re-check.

People lose funds by copying a look-alike address or a fake token contract. TrueAddress
uses Primus zkTLS attestations to prove that an official page, for example Circle's USDC
address page, showed a given address for a given chain. The proof is checked by the Primus
task contract and kept onchain.

## Status (17 Dec 2026)

| Part | State |
|---|---|
| Live attestation of Circle's page (USDC on Base row) on Base Sepolia | Works: 3 tries, 1 pass, 1 XPath error, 1 network error (see `docs/RESEARCH.md`) |
| Live attestation of a keyless JSON source (Gate) | Works: 1 run |
| Registry contract | Built and tested (24 Foundry tests, 5 against the real Base Sepolia proof); not deployed |
| Shared checker (`packages/core`) | Built: same checks off chain, look-alike detection; 10 tests |
| Web "check before you send" page | Not built |
| MetaMask Snap | Not built; install rules not confirmed |

Testnet only. Nothing here is on mainnet.

## Not affiliated

Built on the Primus Network (https://primuslabs.xyz). Not made or endorsed by Primus Labs,
Circle, or any project whose page is attested.
