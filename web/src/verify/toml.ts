// Reads the parts of our own stellar.toml the verify page uses: ACCOUNTS, and the convenience copy of the
// anchor keys ([[ACTEVIDENCE_ANCHOR_KEYS]]). Enough TOML for the file we publish (strings, arrays of
// strings, tables); anything else is ignored.

export interface AnchorKey {
  publicKey: string;
  validFrom: string;
  validUntil: string;
}

export interface OurToml {
  accounts: string[];
  anchorKeys: AnchorKey[];
}

function strings(value: string): string[] {
  return [...value.matchAll(/"([^"\\]*)"/g)].map((m) => m[1]!);
}

export function parseToml(text: string): OurToml {
  const out: OurToml = { accounts: [], anchorKeys: [] };
  let table = '';
  let key: Partial<AnchorKey> | null = null;
  const lines = text.split('\n').map((l) => l.replace(/#.*$/, '').trim());
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    if (!line) continue;
    if (line.startsWith('[[')) {
      table = line.slice(2, line.indexOf(']]')).trim();
      if (table === 'ACTEVIDENCE_ANCHOR_KEYS') {
        key = {};
        out.anchorKeys.push(key as AnchorKey);
      }
      continue;
    }
    if (line.startsWith('[')) {
      table = line.slice(1, line.indexOf(']')).trim();
      key = null;
      continue;
    }
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    const name = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    // An array may continue over several lines.
    while (value.startsWith('[') && !value.includes(']') && i + 1 < lines.length) value += ` ${lines[++i]}`;
    if (table === '' && name === 'ACCOUNTS') out.accounts = strings(value);
    if (table === 'ACTEVIDENCE_ANCHOR_KEYS' && key) {
      const s = strings(value)[0] ?? '';
      if (name === 'public_key') key.publicKey = s;
      if (name === 'valid_from') key.validFrom = s;
      if (name === 'valid_until') key.validUntil = s;
    }
  }
  out.anchorKeys = out.anchorKeys.filter((k) => k.publicKey);
  return out;
}

/** Keys the list shows as valid at `at` (ISO time). A convenience copy: the proof is on chain. */
export function keysValidAt(keys: AnchorKey[], at: string): string[] {
  const t = Date.parse(at);
  return keys
    .filter((k) => Date.parse(k.validFrom) <= t && (!k.validUntil || t < Date.parse(k.validUntil)))
    .map((k) => k.publicKey);
}
