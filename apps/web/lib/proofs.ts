import { createPublicClient, fallback, http } from "viem";
import { baseSepolia } from "viem/chains";
import {
  CHAINS,
  PROOFS,
  PRIMUS_TASK,
  TRUEADDRESS_SUBMITTER,
  checkTask,
  sourceById,
  taskAbi,
  type ProvenEntry,
  type TaskInfoLike,
} from "@trueaddress/core";

/** Public Base Sepolia RPCs (both allow browser requests). Override for testing with NEXT_PUBLIC_RPC_URLS. */
const RPC_URLS = (process.env.NEXT_PUBLIC_RPC_URLS ?? "https://sepolia.base.org,https://base-sepolia-rpc.publicnode.com")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const client = createPublicClient({
  chain: baseSepolia,
  transport: fallback(RPC_URLS.map((u) => http(u, { timeout: 10_000, retryCount: 1 }))),
});

export type LoadResult = {
  proven: ProvenEntry[];
  failed: { taskId: string; sourceId: string; reason: string }[];
};

/**
 * Reads every listed Primus task from the Primus task contract and keeps only those that pass
 * the same checks as the registry contract. Nothing from the committed list is trusted on its own.
 */
export async function loadProofs(): Promise<LoadResult> {
  const out: LoadResult = { proven: [], failed: [] };
  await Promise.all(
    PROOFS.map(async (p) => {
      const source = sourceById(p.sourceId);
      try {
        const task = (await client.readContract({
          address: PRIMUS_TASK[84532],
          abi: taskAbi,
          functionName: "queryTask",
          args: [p.taskId],
        })) as unknown as TaskInfoLike;
        const r = checkTask(source, task, TRUEADDRESS_SUBMITTER);
        if (r.ok) {
          out.proven.push({ source, address: r.address, attestedAtMs: r.attestedAtMs, taskId: p.taskId, reportTx: p.reportTx, attestor: r.attestor });
        } else {
          out.failed.push({ taskId: p.taskId, sourceId: p.sourceId, reason: r.reason });
        }
      } catch (e) {
        out.failed.push({ taskId: p.taskId, sourceId: p.sourceId, reason: `could not read the Primus task (${e instanceof Error ? e.name : "error"})` });
      }
    }),
  );
  // Stable order: the network list order, not whichever read finished first.
  const rank = (id: number) => {
    const i = CHAINS.findIndex((c) => c.id === id);
    return i === -1 ? CHAINS.length : i;
  };
  out.proven.sort((x, y) => rank(x.source.chainId) - rank(y.source.chainId));
  return out;
}
