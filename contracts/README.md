# contracts (Foundry)

`TrueAddressRegistry` records the address an official page was proven to show.
`record(sourceId, taskId, addressString)` can be called by anyone. It reverts unless all hold:

1. The Primus task status is SUCCESS (1) and the task was submitted by `primusSubmitter`.
2. One task result's `data` equals the source's pinned template with `addressString` filled in.
   The template contains the page's own label cell (for example `Base`), so the label is proven.
3. That result made exactly one GET request, with no body, to the source's exact URL.
4. It revealed exactly one field, with the pinned key name and parse path (as stored onchain).
5. The task was not used before, and its attestation is newer than the source's current one.

Set by the owner, not proven: which pages count, display names, and the label → chain id mapping.
Request headers read back empty on the tasks we checked, so only our own wallet's tasks are accepted.
One task must reveal exactly one field. Putting several rows in one attestation would need a contract change.

`check(chainId, address)` returns whether an active source currently lists that address.

## Commands

```bash
git submodule update --init      # forge-std
forge test                       # 20 unit tests (mock) + 6 read-only fork tests on Base Sepolia
forge test --no-match-contract Fork   # offline only
```

The fork tests read the real tasks from 16–17 Dec 2026 (UTC): every proof in `packages/core/proofs.json`
(all must record), run 4 (unfinished), run 1 (Gate, a different page). They spend nothing.

Deployed on Base Sepolia at `0x158c5bF9113e0bb065f9Cc78177a4bEA51dD4477` with six sources and six
recorded proofs. Details (tx, block, commit, compiler) in `deployments/base-sepolia.json`; the
live read-only check is `packages/core/test/registry.live.test.ts`.
