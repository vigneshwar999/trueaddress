import { getAddress, isAddress } from "viem";
import { findLookAlike } from "./check.js";
import type { Source } from "./sources.js";
import proofsJson from "../proofs.json";

export type ProofRef = { sourceId: string; taskId: `0x${string}`; reportTx: `0x${string}` };
export const PROOFS: readonly ProofRef[] = (proofsJson as { proofs: ProofRef[] }).proofs;
export const PROOF_CHAIN_ID: number = (proofsJson as { proofChainId: number }).proofChainId;

/** Chains a user can pick. Only some have proven sources; see `coveredChains`. */
export const CHAINS = [
  { id: 8453, name: "Base" },
  { id: 1, name: "Ethereum" },
  { id: 42161, name: "Arbitrum One" },
  { id: 10, name: "OP Mainnet" },
  { id: 137, name: "Polygon PoS" },
  { id: 43114, name: "Avalanche C-Chain" },
] as const;

export function chainName(id: number): string {
  return CHAINS.find((c) => c.id === id)?.name ?? `chain ${id}`;
}

/** An address whose proof was re-checked live (checkTask passed). */
export type ProvenEntry = {
  source: Source;
  address: string;
  attestedAtMs: number;
  taskId: string;
  reportTx: string;
  attestor: string;
};

export type Verdict =
  | { kind: "invalid"; reason: string }
  | { kind: "match"; entry: ProvenEntry }
  | { kind: "wrong-chain"; entry: ProvenEntry; chosenChainId: number; /** proven address of the same asset on the chosen chain, if any */ expected?: ProvenEntry }
  | { kind: "look-alike"; entry: ProvenEntry; prefix: number; suffix: number }
  | { kind: "not-listed"; chosenChainId: number };

/** What to tell the user about `input` on `chainId`, given the live-checked entries. */
export function verdict(input: string, chainId: number, proven: readonly ProvenEntry[]): Verdict {
  const s = input.trim();
  if (!/^0x[0-9a-fA-F]{40}$/.test(s)) return { kind: "invalid", reason: "An address is 0x followed by 40 hex characters." };
  // Mixed case means a checksum was applied; a wrong one usually means a typo or tampering.
  if (!isAddress(s, { strict: true })) return { kind: "invalid", reason: "The capital letters (checksum) are wrong. This often means a typo or an edited address." };
  const a = getAddress(s);
  const same = proven.filter((e) => getAddress(e.address) === a);
  const here = same.find((e) => e.source.chainId === chainId);
  if (here) return { kind: "match", entry: here };
  if (same[0]) {
    const s0 = same[0];
    const expected = proven.find((e) => e.source.chainId === chainId && e.source.asset === s0.source.asset && e.source.issuer === s0.source.issuer);
    return { kind: "wrong-chain", entry: s0, chosenChainId: chainId, ...(expected ? { expected } : {}) };
  }
  const la = findLookAlike(a, proven.map((e) => e.address));
  if (la) {
    const entry = proven.find((e) => e.address === la.address)!;
    return { kind: "look-alike", entry, prefix: la.prefix, suffix: la.suffix };
  }
  return { kind: "not-listed", chosenChainId: chainId };
}
