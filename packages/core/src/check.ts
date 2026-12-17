import { expectedData, extractAddress, type Source } from "./sources.js";

export const TASK_SUCCESS = 1;

/** The slice of Primus `queryTask` output we use (field names as viem decodes the task ABI). */
export type TaskInfoLike = {
  submitter: string;
  taskStatus: number;
  taskResults: readonly {
    attestor: string;
    attestation: {
      request: readonly { url: string; header: string; method: string; body: string }[];
      responseResolve: readonly { oneUrlResponseResolve: readonly { keyName: string; parseType: string; parsePath: string }[] }[];
      data: string;
      timestamp: bigint | number;
    };
  }[];
};

export type ProofCheck =
  | { ok: true; address: string; attestor: string; attestedAtMs: number }
  | { ok: false; reason: string };

/**
 * The same checks TrueAddressRegistry.record() makes, done off chain on a queryTask result.
 * Used by the web page so it can show a proof even before the registry is deployed.
 */
export function checkTask(source: Source, task: TaskInfoLike, submitter: string): ProofCheck {
  if (Number(task.taskStatus) !== TASK_SUCCESS) return { ok: false, reason: `Primus task status is ${task.taskStatus}, not SUCCESS` };
  if (task.submitter.toLowerCase() !== submitter.toLowerCase()) return { ok: false, reason: "task was not submitted by the TrueAddress wallet" };
  for (const r of task.taskResults) {
    const att = r.attestation;
    const address = extractAddress(source, att.data);
    if (!address) continue;
    const req = att.request;
    if (req.length !== 1 || req[0]!.url !== source.url || req[0]!.method !== "GET" || req[0]!.body !== "") {
      return { ok: false, reason: "proof is not a plain GET of the pinned page" };
    }
    const rr = att.responseResolve;
    const f = rr.length === 1 && rr[0]!.oneUrlResponseResolve.length === 1 ? rr[0]!.oneUrlResponseResolve[0]! : null;
    if (!f || f.keyName !== source.keyName || f.parsePath !== source.parsePathOnchain) {
      return { ok: false, reason: "proof did not read the pinned part of the page" };
    }
    if (expectedData(source, address) !== att.data) return { ok: false, reason: "data does not match the template" };
    return { ok: true, address, attestor: r.attestor, attestedAtMs: Number(att.timestamp) };
  }
  return { ok: false, reason: "no result in this task matches the source's template" };
}

export type LookAlike = { address: string; prefix: number; suffix: number };

/**
 * Address poisoning copies the first and last characters of a real address. Returns the known
 * address that `input` imitates (same first `minEdge` and last `minEdge` hex digits, different
 * middle), or null. An exact match is not a look-alike.
 */
export function findLookAlike(input: string, known: readonly string[], minEdge = 4): LookAlike | null {
  const a = input.toLowerCase().replace(/^0x/, "");
  if (!/^[0-9a-f]{40}$/.test(a)) return null;
  let best: LookAlike | null = null;
  for (const k of known) {
    const b = k.toLowerCase().replace(/^0x/, "");
    if (a === b) return null;
    let prefix = 0;
    while (prefix < 40 && a[prefix] === b[prefix]) prefix++;
    let suffix = 0;
    while (suffix < 40 && a[39 - suffix] === b[39 - suffix]) suffix++;
    if (prefix >= minEdge && suffix >= minEdge && (!best || prefix + suffix > best.prefix + best.suffix)) {
      best = { address: k, prefix, suffix };
    }
  }
  return best;
}
