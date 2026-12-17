import raw from "../sources.json";

/** A page we treat as official, and exactly how a Primus proof of it must look. */
export type Source = {
  id: string;
  /** Display names, set by us (not proven). */
  issuer: string;
  asset: string;
  /** The label as the page shows it, e.g. "Base". It is inside `template`, so it is proven. */
  chainLabel: string;
  /** Our mapping of chainLabel to a chain id (not proven). */
  chainId: number;
  url: string;
  keyName: string;
  /** The parse path sent to the SDK. */
  parsePath: string;
  /** The parse path as the Primus task contract stores it (the SDK appends "?" for HTML). */
  parsePathOnchain: string;
  /** attestation.data === template.join(addressString) */
  template: string[];
};

export const SOURCES: readonly Source[] = (raw as { sources: Source[] }).sources;

export function sourceById(id: string): Source {
  const s = SOURCES.find((x) => x.id === id);
  if (!s) throw new Error(`unknown source ${id}`);
  return s;
}

/** The exact attestation.data a proof must hold for `addressString` on `source`. */
export function expectedData(source: Source, addressString: string): string {
  return source.template.join(addressString);
}

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/;

/**
 * Reads the address out of attestation.data, or null if the data does not fit the template
 * exactly (wrong label, changed markup, two different addresses...).
 */
export function extractAddress(source: Source, data: string): string | null {
  const [first, ...rest] = source.template;
  if (first === undefined || rest.length === 0 || !data.startsWith(first)) return null;
  const candidate = data.slice(first.length, first.length + 42);
  if (!ADDRESS_RE.test(candidate)) return null;
  return expectedData(source, candidate) === data ? candidate : null;
}
