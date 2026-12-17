import { describe, expect, it } from "vitest";
import { verdict, sourceById, PROOFS, type ProvenEntry } from "../src/index.js";

const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";
const entry: ProvenEntry = {
  source: sourceById("circle-usdc-base"),
  address: USDC,
  attestedAtMs: 1797451856966,
  taskId: PROOFS[0]!.taskId,
  reportTx: PROOFS[0]!.reportTx,
  attestor: "0x0DE886e31723e64Aa72e51977B14475fB66a9f72",
};

describe("verdict", () => {
  it("match, in any letter case, with spaces", () => {
    expect(verdict(` ${USDC.toLowerCase()} `, 8453, [entry]).kind).toBe("match");
    expect(verdict(USDC, 8453, [entry]).kind).toBe("match");
  });
  it("right address, wrong chain", () => {
    expect(verdict(USDC, 1, [entry])).toMatchObject({ kind: "wrong-chain", chosenChainId: 1 });
  });
  it("wrong chain shows the proven address for the chosen chain when there is one", () => {
    const eth: ProvenEntry = { ...entry, source: sourceById("circle-usdc-ethereum"), address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" };
    const v = verdict(eth.address, 8453, [entry, eth]);
    expect(v).toMatchObject({ kind: "wrong-chain", chosenChainId: 8453 });
    expect(v.kind === "wrong-chain" && v.expected?.address).toBe(USDC);
    const v2 = verdict(eth.address, 137, [entry, eth]);
    expect(v2.kind === "wrong-chain" && v2.expected).toBeUndefined();
  });
  it("look-alike", () => {
    expect(verdict("0x8335" + "1".repeat(32) + "2913", 8453, [entry])).toMatchObject({ kind: "look-alike", prefix: 4 });
  });
  it("not listed", () => {
    expect(verdict("0x" + "ab".repeat(20), 8453, [entry]).kind).toBe("not-listed");
  });
  it("nothing proven yet (proof could not be read) never matches", () => {
    expect(verdict(USDC, 8453, []).kind).toBe("not-listed");
  });
  it("invalid input and bad checksum", () => {
    expect(verdict("hello", 8453, [entry]).kind).toBe("invalid");
    expect(verdict(USDC.slice(0, -1), 8453, [entry]).kind).toBe("invalid");
    expect(verdict(USDC.replace("fCD6", "FCD6"), 8453, [entry]).kind).toBe("invalid");
  });
  it("every proof refers to a known source", () => {
    for (const p of PROOFS) expect(() => sourceById(p.sourceId)).not.toThrow();
  });
});
