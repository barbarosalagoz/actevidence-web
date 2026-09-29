// A strict decoder for exactly one Stellar transaction shape, the ActEvidence anchor (docs/VERIFIED.md):
// a v1 transaction envelope from an ed25519 account, time bounds [0, max_time], a hash memo, one
// BumpSequence(0) operation with no operation source, no extension, and 1 to 20 64-byte signatures.
// Anything else throws. No Stellar SDK: the verify page checks the signature itself, with WebCrypto, and
// the result is cross-checked against the SDK's own vectors (shared/stellar-anchor-vectors.json).

export interface AnchorEnvelope {
  /** The Transaction's XDR, as hashed and signed. */
  txBytes: Uint8Array;
  source: Uint8Array;
  fee: number;
  sequence: bigint;
  minTime: bigint;
  maxTime: bigint;
  memoHash: Uint8Array;
  signatures: { hint: Uint8Array; signature: Uint8Array }[];
}

const ENVELOPE_TYPE_TX = 2;
const KEY_TYPE_ED25519 = 0;
const PRECOND_TIME = 1;
const MEMO_HASH = 3;
const BUMP_SEQUENCE = 11;
const MAX_ENVELOPE_BYTES = 4096;

class Reader {
  private pos = 0;
  constructor(private readonly bytes: Uint8Array) {}
  private take(n: number): Uint8Array {
    if (this.pos + n > this.bytes.length) throw new Error('truncated');
    const out = this.bytes.subarray(this.pos, this.pos + n);
    this.pos += n;
    return out;
  }
  u32(): number {
    const b = this.take(4);
    return ((b[0]! << 24) | (b[1]! << 16) | (b[2]! << 8) | b[3]!) >>> 0;
  }
  i32(): number {
    return this.u32() | 0;
  }
  u64(): bigint {
    const hi = BigInt(this.u32());
    return (hi << 32n) | BigInt(this.u32());
  }
  i64(): bigint {
    return BigInt.asIntN(64, this.u64());
  }
  bytesOf(n: number): Uint8Array {
    return Uint8Array.from(this.take(n));
  }
  get offset(): number {
    return this.pos;
  }
  get done(): boolean {
    return this.pos === this.bytes.length;
  }
}

function expect(ok: boolean, what: string): void {
  if (!ok) throw new Error(`not an ActEvidence anchor: ${what}`);
}

export function base64ToBytes(b64: string): Uint8Array {
  if (b64.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(b64)) throw new Error('not base64');
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

export function decodeAnchorEnvelope(b64: string): AnchorEnvelope {
  const bytes = base64ToBytes(b64);
  expect(bytes.length <= MAX_ENVELOPE_BYTES, 'too large');
  const r = new Reader(bytes);
  expect(r.i32() === ENVELOPE_TYPE_TX, 'envelope type');
  const txStart = r.offset;
  expect(r.i32() === KEY_TYPE_ED25519, 'source account type');
  const source = r.bytesOf(32);
  const fee = r.u32();
  const sequence = r.i64();
  expect(sequence > 0n, 'sequence');
  expect(r.i32() === PRECOND_TIME, 'preconditions');
  const minTime = r.u64();
  const maxTime = r.u64();
  expect(minTime === 0n && maxTime > 0n, 'time bounds');
  expect(r.i32() === MEMO_HASH, 'memo type');
  const memoHash = r.bytesOf(32);
  expect(r.u32() === 1, 'operation count');
  expect(r.u32() === 0, 'operation source');
  expect(r.i32() === BUMP_SEQUENCE, 'operation type');
  expect(r.i64() === 0n, 'bump_to');
  expect(r.i32() === 0, 'transaction extension');
  const txBytes = bytes.slice(txStart, r.offset);
  const count = r.u32();
  expect(count >= 1 && count <= 20, 'signature count');
  const signatures = [];
  for (let i = 0; i < count; i++) {
    const hint = r.bytesOf(4);
    expect(r.u32() === 64, 'signature length');
    signatures.push({ hint, signature: r.bytesOf(64) });
  }
  expect(r.done, 'trailing bytes');
  return { txBytes, source, fee, sequence, minTime, maxTime, memoHash, signatures };
}

async function sha256(data: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(data)));
}

/** SHA-256(SHA-256(passphrase) || ENVELOPE_TYPE_TX || transaction XDR): the hash that is signed. */
export async function transactionHash(passphrase: string, txBytes: Uint8Array): Promise<Uint8Array> {
  const networkId = await sha256(new TextEncoder().encode(passphrase));
  const payload = new Uint8Array(32 + 4 + txBytes.length);
  payload.set(networkId, 0);
  payload.set([0, 0, 0, ENVELOPE_TYPE_TX], 32);
  payload.set(txBytes, 36);
  return sha256(payload);
}

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const VERSION_ACCOUNT_ID = 6 << 3; // 'G'

function crc16xmodem(data: Uint8Array): number {
  let crc = 0;
  for (const byte of data) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc;
}

/** A G... account ID to its 32-byte ed25519 key; throws on any other strkey or a bad checksum. */
export function strkeyToPublicKey(g: string): Uint8Array {
  if (g.length !== 56) throw new Error('not a G... key');
  const out: number[] = [];
  let bits = 0;
  let value = 0;
  for (const c of g) {
    const v = BASE32.indexOf(c);
    if (v < 0) throw new Error('not a G... key');
    value = (value << 5) | v;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  const raw = Uint8Array.from(out);
  if (raw.length !== 35 || raw[0] !== VERSION_ACCOUNT_ID) throw new Error('not a G... key');
  const crc = crc16xmodem(raw.subarray(0, 33));
  if (raw[33] !== (crc & 0xff) || raw[34] !== crc >> 8) throw new Error('bad checksum');
  return raw.slice(1, 33);
}

/** The first of `keys` whose signature on `hash` is in the envelope and verifies (Ed25519), or null. */
export async function verifySignature(
  env: AnchorEnvelope,
  hash: Uint8Array,
  keys: Uint8Array[],
): Promise<Uint8Array | null> {
  for (const { hint, signature } of env.signatures) {
    for (const key of keys) {
      if (key.length !== 32 || !key.subarray(28).every((b, i) => b === hint[i])) continue;
      const pub = await crypto.subtle.importKey('raw', new Uint8Array(key), { name: 'Ed25519' }, false, ['verify']);
      if (await crypto.subtle.verify({ name: 'Ed25519' }, pub, new Uint8Array(signature), new Uint8Array(hash)))
        return key;
    }
  }
  return null;
}
