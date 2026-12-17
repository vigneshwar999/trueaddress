import { describe, expect, it } from "vitest";
import { createPublicClient, http } from "viem";
import { baseSepolia } from "viem/chains";
import { taskAbi, PRIMUS_TASK, sourceById, checkTask, TRUEADDRESS_SUBMITTER, type TaskInfoLike } from "../src/index.js";

// Read-only: reads the real run-3 task through viem, the way the web page will. Skip with OFFLINE=1.
describe.skipIf(process.env.OFFLINE === "1")("live Base Sepolia read", () => {
  it("checkTask accepts the real Circle task as viem decodes it", async () => {
    const client = createPublicClient({ chain: baseSepolia, transport: http("https://sepolia.base.org") });
    const task = (await client.readContract({
      address: PRIMUS_TASK[84532],
      abi: taskAbi,
      functionName: "queryTask",
      args: ["0xe17372669d1137a1dda73166465dda3a546e27e507642989cc53297fbce9b26c"],
    })) as unknown as TaskInfoLike;
    const r = checkTask(sourceById("circle-usdc-base"), task, TRUEADDRESS_SUBMITTER);
    expect(r).toMatchObject({ ok: true, address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", attestedAtMs: 1797451856966 });
  }, 30000);
});
