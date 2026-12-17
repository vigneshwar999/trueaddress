import { Checker } from "@/components/Checker";

export default function Home() {
  return (
    <main className="mx-auto max-w-3xl px-5 pb-16 sm:px-6">
      <header className="flex items-center justify-between py-6">
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="grid h-8 w-8 place-items-center rounded-lg bg-ink text-sm font-bold text-white">
            T
          </span>
          <span className="text-lg font-bold tracking-tight">TrueAddress</span>
        </div>
        <span className="rounded-full border border-line bg-card px-3 py-1 text-xs font-medium text-muted">Testnet preview</span>
      </header>

      <section className="pb-8 pt-6 sm:pt-10">
        <h1 className="text-3xl font-bold leading-tight tracking-tight sm:text-[42px]">Is this the real token contract?</h1>
        <p className="mt-4 max-w-2xl text-lg leading-relaxed text-muted">
          Paste a token address. We check it against the issuer&apos;s own website, using a{" "}
          <a className="text-accent underline" href="https://primuslabs.xyz" target="_blank" rel="noreferrer">
            Primus
          </a>{" "}
          zkTLS proof that your browser re-checks on chain. The address comes from the issuer&apos;s page itself; we only choose which pages count.
        </p>
      </section>

      <Checker />

      <section className="mt-12 grid gap-4 sm:grid-cols-3">
        {[
          ["1. Prove the page", "A Primus attestor fetches the issuer's page over TLS and proves one table row: the network name and the address."],
          ["2. Check it on chain", "The Primus task contract stores the proof. It records exactly which page and which row were read."],
          ["3. Re-check in your browser", "This page reads the proof back and checks the page, the row, the label and the address before it says “match”."],
        ].map(([t, d]) => (
          <div key={t} className="rounded-2xl border border-line bg-card p-5">
            <h3 className="font-semibold">{t}</h3>
            <p className="mt-2 text-sm leading-relaxed text-muted">{d}</p>
          </div>
        ))}
      </section>

      <section className="mt-10 rounded-2xl border border-line bg-card p-5 text-sm leading-relaxed sm:p-6">
        <h2 className="text-base font-semibold">What a match means, and what it does not</h2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-muted">
          <li>It means the issuer&apos;s page showed this address for that network at the time shown. Pages can change; check the age.</li>
          <li>It does not mean a token or project is safe. It only answers &ldquo;is this the address the issuer publishes?&rdquo;</li>
          <li>
            Which pages count, and that &ldquo;Base&rdquo; means Base mainnet (chain 8453), are our choices, not part of the proof.
          </li>
          <li>Your browser checks the proof as stored by the Primus task contract, read through a public RPC: task status, page, row, label and address. A match trusts the Primus attestor that made the proof, the Primus contract and that RPC. It does not re-check the attestor&apos;s signature itself.</li>
          <li>Proofs are on Base Sepolia (a test network) while the addresses are mainnet addresses. This is a preview.</li>
        </ul>
      </section>

      <footer className="mt-12 border-t border-line pt-6 text-xs leading-relaxed text-muted">
        Built on the Primus Network. Not made or endorsed by Primus Labs, Circle, or any issuer whose page is proven.
      </footer>
    </main>
  );
}
