import { describe, expect, it } from "vitest";
import { createPublicClient, http, keccak256, type Abi } from "viem";
import { baseSepolia } from "viem/chains";
import deployment from "../../../contracts/deployments/base-sepolia.json";
import artifact from "../../../contracts/deployments/TrueAddressRegistry.artifact.json"; // slim copy of the build used for the deploy
import predicted from "./fixtures/predicted-data.json";
import { SOURCES, PROOFS, PRIMUS_TASK, TRUEADDRESS_SUBMITTER } from "../src/index.js";

// Read-only checks of the deployed registry on Base Sepolia. Skip with OFFLINE=1.
const abi = artifact.abi as Abi;
const reg = { address: deployment.address as `0x${string}`, abi } as const;
const client = createPublicClient({ chain: baseSepolia, transport: http("https://sepolia.base.org") });
const P = predicted as Record<string, { address: `0x${string}` }>;

describe.skipIf(process.env.OFFLINE === "1")("deployed registry", () => {
  it("has the expected owner, submitter, task contract and sources", async () => {
    const [owner, submitter, task, count] = await Promise.all([
      client.readContract({ ...reg, functionName: "owner" }),
      client.readContract({ ...reg, functionName: "primusSubmitter" }),
      client.readContract({ ...reg, functionName: "primusTask" }),
      client.readContract({ ...reg, functionName: "sourceCount" }),
    ]);
    expect(owner).toBe(TRUEADDRESS_SUBMITTER);
    expect(submitter).toBe(TRUEADDRESS_SUBMITTER);
    expect(task).toBe(PRIMUS_TASK[84532]);
    expect(count).toBe(BigInt(SOURCES.length));
  }, 30000);

  it("each source matches sources.json and its proven address is found", async () => {
    for (let i = 0; i < SOURCES.length; i++) {
      const s = SOURCES[i]!;
      const g = (await client.readContract({ ...reg, functionName: "getSource", args: [BigInt(i)] })) as {
        chainLabel: string; chainId: bigint; url: string; parsePath: string; template: readonly string[]; active: boolean;
      };
      expect([g.chainLabel, g.chainId, g.url, g.parsePath, g.active]).toEqual([s.chainLabel, BigInt(s.chainId), s.url, s.parsePathOnchain, true]);
      expect([...g.template]).toEqual(s.template);
      const [found, sid, entry] = (await client.readContract({ ...reg, functionName: "check", args: [BigInt(s.chainId), P[s.id]!.address] })) as [boolean, bigint, { taskId: string }];
      expect(found).toBe(true);
      expect(sid).toBe(BigInt(i));
      expect(entry.taskId.toLowerCase()).toBe(PROOFS.find((p) => p.sourceId === s.id)!.taskId.toLowerCase());
    }
  }, 60000);

  it("look-alike and wrong chain are not found", async () => {
    const base = P["circle-usdc-base"]!.address;
    const [f1] = (await client.readContract({ ...reg, functionName: "check", args: [8453n, "0x8335891111111111111111111111111111102913"] })) as [boolean];
    const [f2] = (await client.readContract({ ...reg, functionName: "check", args: [1n, base] })) as [boolean];
    expect([f1, f2]).toEqual([false, false]);
  }, 30000);

  it("deployed code matches the build artifact", async () => {
    const code = (await client.getCode({ address: reg.address }))!;
    const built = artifact.deployedBytecode.object as `0x${string}`;
    expect(code.length).toBe(built.length);
    // Immutables (primusTask) are written into the code at deploy time; the compiler lists where.
    // Blank those slots in the deployed code, check they hold the expected value, then compare.
    const refs = Object.values(artifact.deployedBytecode.immutableReferences as Record<string, { start: number; length: number }[]>).flat();
    expect(refs.length).toBeGreaterThan(0);
    let masked = code.slice(2);
    for (const r of refs) {
      const slot = masked.slice(r.start * 2, (r.start + r.length) * 2);
      expect(BigInt("0x" + slot)).toBe(BigInt(PRIMUS_TASK[84532]));
      masked = masked.slice(0, r.start * 2) + "0".repeat(r.length * 2) + masked.slice((r.start + r.length) * 2);
    }
    expect(keccak256(`0x${masked}`)).toBe(keccak256(built));
  }, 30000);
});
