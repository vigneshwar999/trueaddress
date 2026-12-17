import { Checker } from "@/components/Checker";

export default function Home() {
  return (
    <main className="mx-auto max-w-4xl px-5 pb-16 sm:px-8">
      <header className="flex items-center justify-between border-b border-ink py-5 shadow-[0_4px_0_-3px_var(--color-ink)]">
        <div className="flex items-center gap-2.5">
          <span aria-hidden className="grid h-8 w-8 place-items-center rounded-full border-2 border-ink font-serif text-sm font-semibold">
            T
          </span>
          <span className="font-serif text-xl font-semibold">TrueAddress</span>
        </div>
        <span className="smallcaps border border-ink px-2.5 py-0.5 text-sm">Testnet preview</span>
      </header>

      <section className="pb-10 pt-10 text-center sm:pt-14">
        <p className="smallcaps text-[15px] text-gold">Primus zkTLS proofs · Base Sepolia testnet</p>
        <h1 className="mt-3 font-serif text-[34px] font-semibold leading-tight sm:text-[54px]">Is this the real token contract?</h1>
        <p className="mx-auto mt-4 max-w-2xl text-lg leading-relaxed text-muted">
          Paste a token address. We check it against the issuer&apos;s own website, using a{" "}
          <a className="font-semibold text-accent underline" href="https://primuslabs.xyz" target="_blank" rel="noreferrer">
            Primus
          </a>{" "}
          zkTLS proof that your browser re-checks on chain. The address comes from the issuer&apos;s page itself; we only choose which pages count.
        </p>
      </section>

      <Checker />

      <section className="mt-14 grid gap-6 border-t border-ink pt-8 sm:grid-cols-3">
        {[
          ["1. Prove the page", "A Primus attestor fetches the issuer's page over TLS and proves one table row: the network name and the address."],
          ["2. Check it on chain", "The Primus task contract stores the proof. It records exactly which page and which row were read."],
          ["3. Re-check in your browser", "This page reads the proof back and checks the page, the row, the label and the address before it says “match”."],
        ].map(([t, d]) => (
          <div key={t}>
            <h3 className="font-serif text-lg font-semibold">{t}</h3>
            <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{d}</p>
          </div>
        ))}
      </section>

      <section className="frame mt-10 border border-line bg-card p-6 text-[15px] leading-relaxed sm:p-8">
        <h2 className="font-serif text-lg font-semibold">What a match means, and what it does not</h2>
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

      <footer className="smallcaps mt-12 border-t border-ink pt-6 text-center text-sm leading-relaxed text-muted">
        Built on the Primus Network. Not made or endorsed by Primus Labs, Circle, or any issuer whose page is proven.
      </footer>
    </main>
  );
}
