import { describe, expect, it } from "vitest";
import fixture from "./fixtures/circle-base-task.json";
import { SOURCES, sourceById, expectedData, extractAddress, checkTask, findLookAlike, TRUEADDRESS_SUBMITTER, type TaskInfoLike } from "../src/index.js";

const src = sourceById("circle-usdc-base");
const USDC = "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913";

/** The real Base Sepolia task, shaped like viem's queryTask output. */
function realTask(): TaskInfoLike {
  return {
    submitter: fixture.submitter,
    taskStatus: fixture.taskStatus,
    taskResults: [{
      attestor: fixture.attestor,
      attestation: {
        request: fixture.request,
        responseResolve: fixture.responseResolve.map((r) => ({ oneUrlResponseResolve: r })),
        data: fixture.data,
        timestamp: BigInt(fixture.timestamp),
      },
    }],
  };
}

describe("sources", () => {
  it("source ids are unique", () => {
    expect(new Set(SOURCES.map((s) => s.id)).size).toBe(SOURCES.length);
  });
  it("template rebuilds the real attested data", () => {
    expect(expectedData(src, USDC)).toBe(fixture.data);
  });
  it("pinned onchain path is the sent path plus ?", () => {
    expect(src.parsePathOnchain).toBe(`${src.parsePath}?`);
  });
  it("extracts the address from real data", () => {
    expect(extractAddress(src, fixture.data)).toBe(USDC);
  });
  it("rejects data with another label or changed markup", () => {
    expect(extractAddress(src, fixture.data.replace(">Base</td>", ">Base Sepolia</td>"))).toBeNull();
    expect(extractAddress(src, fixture.data.replace("noreferrer", "noopener"))).toBeNull();
  });
  it("rejects data where the two address copies differ", () => {
    const i = fixture.data.lastIndexOf(USDC);
    const tampered = fixture.data.slice(0, i) + USDC.slice(0, -1) + "4" + fixture.data.slice(i + 42);
    expect(extractAddress(src, tampered)).toBeNull();
  });
});

describe("checkTask", () => {
  it("accepts the real task", () => {
    const r = checkTask(src, realTask(), TRUEADDRESS_SUBMITTER);
    expect(r).toEqual({ ok: true, address: USDC, attestor: fixture.attestor, attestedAtMs: fixture.timestamp });
  });
  it("rejects unfinished, foreign, or off-page tasks", () => {
    expect(checkTask(src, { ...realTask(), taskStatus: 0 }, TRUEADDRESS_SUBMITTER).ok).toBe(false);
    expect(checkTask(src, realTask(), "0x000000000000000000000000000000000000beef").ok).toBe(false);
    const t = realTask();
    const wrongUrl = { ...t, taskResults: [{ ...t.taskResults[0]!, attestation: { ...t.taskResults[0]!.attestation, request: [{ ...fixture.request[0]!, url: src.url + "?x" }] } }] };
    expect(checkTask(src, wrongUrl, TRUEADDRESS_SUBMITTER)).toMatchObject({ ok: false });
    const wrongPath = { ...t, taskResults: [{ ...t.taskResults[0]!, attestation: { ...t.taskResults[0]!.attestation, responseResolve: [{ oneUrlResponseResolve: [{ keyName: src.keyName, parseType: "", parsePath: "//x?" }] }] } }] };
    expect(checkTask(src, wrongPath, TRUEADDRESS_SUBMITTER)).toMatchObject({ ok: false });
  });
});

describe("findLookAlike", () => {
  it("flags a poisoned address with the same ends", () => {
    const fake = "0x8335" + "0".repeat(32) + "2913";
    expect(findLookAlike(fake, [USDC])).toMatchObject({ address: USDC, prefix: 4, suffix: 5 }) // "...02913" vs "...02913": the 0 before 2913 matches too;
  });
  it("does not flag the real address, other addresses, or bad input", () => {
    expect(findLookAlike(USDC.toLowerCase(), [USDC])).toBeNull();
    expect(findLookAlike("0x" + "1".repeat(40), [USDC])).toBeNull();
    expect(findLookAlike("hello", [USDC])).toBeNull();
  });
});

import predicted from "./fixtures/predicted-data.json";

describe("all Circle sources (predicted data, from the SDK parser on the saved page)", () => {
  const P = predicted as Record<string, { address: string; data: string }>;
  it("has a prediction for every source", () => {
    expect(Object.keys(P).sort()).toEqual(SOURCES.map((s) => s.id).sort());
  });
  for (const s of SOURCES) {
    it(`${s.id}: template rebuilds the data and reads the address back`, () => {
      const p = P[s.id]!;
      expect(expectedData(s, p.address)).toBe(p.data);
      expect(extractAddress(s, p.data)).toBe(p.address);
      expect(p.data).toContain(`>${s.chainLabel}</td>`);
    });
  }
  it("mixed-case rows keep the lowercase link copy fixed", () => {
    const eth = sourceById("circle-usdc-ethereum");
    const p = P[eth.id]!;
    expect(eth.template.length).toBe(2);
    expect(eth.template.join("")).toContain(p.address.toLowerCase());
    // A proof where the link copy changed must not be accepted.
    expect(extractAddress(eth, p.data.replace(p.address.toLowerCase(), "0x" + "1".repeat(40)))).toBeNull();
  });
  it("chain ids are unique per source", () => {
    expect(new Set(SOURCES.map((s) => s.chainId)).size).toBe(SOURCES.length);
  });
});
