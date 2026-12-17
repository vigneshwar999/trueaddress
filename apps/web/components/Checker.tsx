"use client";

import { useEffect, useState } from "react";
import { CHAINS, chainName, verdict, type ProvenEntry, type Verdict } from "@trueaddress/core";
import { loadProofs, type LoadResult } from "@/lib/proofs";
import { SEPOLIA_SCAN, age, short, utc } from "@/lib/format";

type Load = { state: "loading" } | { state: "ready"; result: LoadResult } | { state: "error" };

export function Checker() {
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [chainId, setChainId] = useState<number>(8453);
  const [input, setInput] = useState("");
  const [result, setResult] = useState<Verdict | null>(null);

  useEffect(() => {
    let alive = true;
    loadProofs()
      .then((r) => alive && setLoad({ state: "ready", result: r }))
      .catch(() => alive && setLoad({ state: "error" }));
    return () => {
      alive = false;
    };
  }, []);

  const proven = load.state === "ready" ? load.result.proven : [];
  const canCheck = load.state === "ready" && load.result.proven.length > 0;

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canCheck) return;
    setResult(verdict(input, chainId, proven));
  }

  return (
    <div className="space-y-8">
      <form onSubmit={onSubmit} className="border border-ink bg-card p-5 outline outline-1 outline-offset-4 outline-ink sm:p-7">
        <div className="grid gap-4 sm:grid-cols-[190px_1fr]">
          <label className="block">
            <span className="smallcaps mb-1.5 block text-[15px] text-muted">Network</span>
            <select
              value={chainId}
              onChange={(e) => {
                setChainId(Number(e.target.value));
                setResult(null);
              }}
              className="h-12 w-full border border-line bg-white px-3 text-base focus:outline-2 focus:outline-offset-2 focus:outline-ink"
            >
              {CHAINS.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block">
            <span className="smallcaps mb-1.5 block text-[15px] text-muted">Token contract address</span>
            <input
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setResult(null);
              }}
              placeholder="0x…"
              spellCheck={false}
              autoComplete="off"
              className="addr h-12 w-full border border-line bg-white px-3 text-[15px] focus:outline-2 focus:outline-offset-2 focus:outline-ink"
            />
          </label>
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={!canCheck || input.trim() === ""}
            className="h-12 bg-ink px-7 font-serif text-base font-semibold text-paper transition hover:bg-black focus:outline-2 focus:outline-offset-2 focus:outline-ink disabled:cursor-not-allowed disabled:opacity-40"
          >
            Check address
          </button>
          <ProofStatus load={load} />
        </div>
      </form>

      {result && <ResultCard v={result} input={input.trim()} />}

      <Coverage load={load} />
    </div>
  );
}

function ProofStatus({ load }: { load: Load }) {
  if (load.state === "loading") return <span className="text-sm text-muted">Re-checking proofs on Base Sepolia…</span>;
  if (load.state === "error" || (load.state === "ready" && load.result.proven.length === 0))
    return (
      <span className="text-sm font-medium text-bad">
        Could not re-check the proofs right now, so no address can be confirmed. Try again later.
      </span>
    );
  const { proven, failed } = load.result;
  return (
    <span className="flex items-center gap-2 text-sm text-muted">
      <span aria-hidden className="h-2 w-2 shrink-0 rounded-full bg-good" />
      {proven.length} of {proven.length + failed.length} proof{proven.length + failed.length === 1 ? "" : "s"} re-checked live
      on Base Sepolia just now.
    </span>
  );
}

function ResultCard({ v, input }: { v: Verdict; input: string }) {
  switch (v.kind) {
    case "invalid":
      return (
        <Card tone="neutral" icon="?" title="That is not a valid address">
          <p>{v.reason}</p>
        </Card>
      );
    case "match":
      return (
        <Card tone="good" icon="✓" title={`Matches ${v.entry.source.issuer}'s own page: ${v.entry.source.asset} on ${chainName(v.entry.source.chainId)}`}>
          <p>
            {v.entry.source.issuer}&apos;s page{" "}
            <a className="font-medium text-accent underline" href={v.entry.source.url} target="_blank" rel="noreferrer">
              {new URL(v.entry.source.url).host}
            </a>{" "}
            showed this address in the &ldquo;{v.entry.source.chainLabel}&rdquo; row when it was proven,{" "}
            <strong>{age(v.entry.attestedAtMs)}</strong> ({utc(v.entry.attestedAtMs)}).
          </p>
          <p className="addr border border-dashed border-line bg-white px-3 py-2.5 text-sm">{v.entry.address}</p>
          <ProofLinks e={v.entry} />
          <p className="mt-3 border border-dashed border-line bg-white p-3 text-sm">
            This is the <strong>token contract</strong>. Use it to add the token, or to check a swap or an approval. It is not an
            address to send money to.
          </p>
        </Card>
      );
    case "wrong-chain":
      return (
        <Card tone="warn" icon="!" title={`This is ${v.entry.source.asset} on ${chainName(v.entry.source.chainId)}, not on ${chainName(v.chosenChainId)}`}>
          <p>
            {v.entry.source.issuer}&apos;s page lists this address for {v.entry.source.chainLabel}. We have no proof for it on{" "}
            {chainName(v.chosenChainId)}. Check which network you are on.
          </p>
          {v.expected && (
            <p className="border border-dashed border-line bg-white p-3 text-sm">
              {v.expected.source.issuer}&apos;s page lists {v.expected.source.asset} on {chainName(v.chosenChainId)} as{" "}
              <span className="addr font-medium">{v.expected.address}</span> (proven {age(v.expected.attestedAtMs)}).
            </p>
          )}
          <ProofLinks e={v.entry} />
        </Card>
      );
    case "look-alike":
      return (
        <Card tone="bad" icon="✕" title={`Looks like ${v.entry.source.asset} on ${chainName(v.entry.source.chainId)}, but it is a different address`}>
          <p>
            The first {v.prefix} and last {v.suffix} characters match {v.entry.source.issuer}&apos;s address, the middle does not.
            Copy-cat addresses like this are a common trick. Do not use it as {v.entry.source.asset}.
          </p>
          <div className="mt-3 space-y-1.5 border border-dashed border-line bg-white p-3 text-left text-sm">
            <Diff label="You entered" value={input} other={v.entry.address} />
            <Diff label={`${v.entry.source.issuer}'s page`} value={v.entry.address} other={input} />
          </div>
          <ProofLinks e={v.entry} />
        </Card>
      );
    case "not-listed":
      return (
        <Card tone="neutral" icon="–" title={`Not in our list for ${chainName(v.chosenChainId)}`}>
          <p>
            This does <strong>not</strong> mean it is fake. TrueAddress only knows the addresses listed below, and the list is
            small for now. Check the issuer&apos;s own website before you use it.
          </p>
        </Card>
      );
  }
}

const TONES = {
  good: { box: "border-good/40", seal: "bg-good-bg text-good", title: "text-good" },
  warn: { box: "border-warn/40", seal: "bg-warn-bg text-warn", title: "text-warn" },
  bad: { box: "border-bad/40", seal: "bg-bad-bg text-bad", title: "text-bad" },
  neutral: { box: "border-line", seal: "", title: "text-ink" },
} as const;

/** Verdicts with a proof behind them read as a certificate with a seal; neutral answers stay plain. */
function Card({ tone, icon, title, children }: { tone: keyof typeof TONES; icon: string; title: string; children: React.ReactNode }) {
  const t = TONES[tone];
  if (tone === "neutral")
    return (
      <section role="status" aria-live="polite" className={`frame border bg-card p-6 sm:p-8 ${t.box}`}>
        <div className="min-w-0 space-y-2 leading-relaxed">
          <h2 className="font-serif text-xl font-semibold leading-snug">
            <span aria-hidden className="mr-2 text-muted">{icon}</span>
            {title}
          </h2>
          {children}
        </div>
      </section>
    );
  return (
    <section role="status" aria-live="polite" className={`frame border bg-card px-6 py-8 text-center sm:px-10 ${t.box}`}>
      <span aria-hidden className={`seal mx-auto grid h-14 w-14 place-items-center rounded-full font-serif text-2xl ${t.seal}`}>
        {icon}
      </span>
      <div className="mx-auto mt-4 min-w-0 max-w-2xl space-y-3 leading-relaxed">
        <h2 className={`font-serif text-[22px] font-semibold leading-snug sm:text-2xl ${t.title}`}>{title}</h2>
        {children}
      </div>
    </section>
  );
}

function ProofLinks({ e }: { e: ProvenEntry }) {
  return (
    <p className="text-sm text-muted">
      Proof: Primus task{" "}
      <a className="addr text-accent underline" href={`${SEPOLIA_SCAN}/tx/${e.reportTx}`} target="_blank" rel="noreferrer">
        {short(e.taskId, 10, 6)}
      </a>{" "}
      on Base Sepolia, re-checked in your browser just now.
    </p>
  );
}

/** Shows `value` with the characters that differ from `other` highlighted. */
function Diff({ label, value, other }: { label: string; value: string; other: string }) {
  const a = value.toLowerCase();
  const b = other.toLowerCase();
  return (
    <div className="grid gap-0.5 sm:grid-cols-[130px_1fr]">
      <span className="text-muted">{label}</span>
      <span className="addr">
        {value.split("").map((ch, i) => (
          <span key={i} className={a[i] === b[i] ? "" : "font-bold text-bad underline decoration-wavy decoration-1 underline-offset-2"}>
            {ch}
          </span>
        ))}
      </span>
    </div>
  );
}

function Coverage({ load }: { load: Load }) {
  return (
    <section className="frame border border-line bg-card p-6 sm:p-8">
      <h2 className="font-serif text-xl font-semibold">What we cover so far</h2>
      <p className="mt-1 text-sm text-muted">Each row is shown only after its proof passes every check in your browser.</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead className="smallcaps text-muted">
            <tr className="border-b border-line">
              <th className="py-2 pr-3 font-medium">Token</th>
              <th className="py-2 pr-3 font-medium">Network</th>
              <th className="py-2 pr-3 font-medium">Address</th>
              <th className="py-2 pr-3 font-medium">Source page</th>
              <th className="py-2 font-medium">Proven</th>
            </tr>
          </thead>
          <tbody>
            {load.state === "loading" && (
              <tr>
                <td colSpan={5} className="py-3 text-muted">
                  Re-checking…
                </td>
              </tr>
            )}
            {load.state === "ready" &&
              load.result.proven.map((e) => (
                <tr key={e.taskId} className="border-b border-line/60 last:border-0">
                  <td className="py-2.5 pr-3 font-medium">
                    {e.source.asset} <span className="text-muted">({e.source.issuer})</span>
                  </td>
                  <td className="py-2.5 pr-3">{chainName(e.source.chainId)}</td>
                  <td className="addr whitespace-nowrap py-2.5 pr-3 [word-break:normal]" title={e.address}>
                    {short(e.address, 8, 6)}
                  </td>
                  <td className="py-2.5 pr-3">
                    <a className="text-accent underline" href={e.source.url} target="_blank" rel="noreferrer">
                      {new URL(e.source.url).host}
                    </a>
                  </td>
                  <td className="py-2.5">
                    <a className="text-accent underline" href={`${SEPOLIA_SCAN}/tx/${e.reportTx}`} target="_blank" rel="noreferrer">
                      {age(e.attestedAtMs)}
                    </a>
                  </td>
                </tr>
              ))}
            {load.state === "ready" &&
              load.result.failed.map((f) => (
                <tr key={f.taskId} className="border-b border-line/60 text-bad last:border-0">
                  <td colSpan={5} className="py-2.5">
                    Proof {short(f.taskId, 10, 6)} ({f.sourceId}) did not pass: {f.reason}. Not shown as proven.
                  </td>
                </tr>
              ))}
            {load.state === "error" && (
              <tr>
                <td colSpan={5} className="py-3 text-bad">
                  Could not reach Base Sepolia.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
