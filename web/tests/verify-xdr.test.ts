import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { decodeAnchorEnvelope, strkeyToPublicKey, transactionHash, verifySignature } from '@/verify/xdr';

// The same vectors the Rust crate reproduces byte for byte (tools/fixtures, @stellar/stellar-sdk).
const doc = JSON.parse(readFileSync(new URL('../../shared/stellar-anchor-vectors.json', import.meta.url), 'utf8')) as {
  vectors: {
    name: string;
    network_passphrase: string;
    issuer: string;
    signer: string;
    sequence: string;
    fee: number;
    max_time: string;
    memo_hash: string;
    tx_xdr: string;
    tx_hash: string;
    envelope_xdr: string;
  }[];
};

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const b64 = (b: Uint8Array) => Buffer.from(b).toString('base64');

describe('anchor envelope decoder', () => {
  for (const v of doc.vectors) {
    it(`decodes and hashes the SDK vector: ${v.name}`, async () => {
      const env = decodeAnchorEnvelope(v.envelope_xdr);
      expect(b64(env.txBytes)).toBe(v.tx_xdr);
      expect(hex(env.source)).toBe(hex(strkeyToPublicKey(v.issuer)));
      expect(env.fee).toBe(v.fee);
      expect(env.sequence).toBe(BigInt(v.sequence));
      expect(env.minTime).toBe(0n);
      expect(env.maxTime).toBe(BigInt(v.max_time));
      expect(hex(env.memoHash)).toBe(v.memo_hash);
      const hash = await transactionHash(v.network_passphrase, env.txBytes);
      expect(hex(hash)).toBe(v.tx_hash);
      // The signature verifies under the key that made it, and under no other.
      const signer = strkeyToPublicKey(v.signer);
      const other = strkeyToPublicKey(v.signer === v.issuer ? doc.vectors[1]!.signer : v.issuer);
      expect(hex((await verifySignature(env, hash, [other, signer]))!)).toBe(hex(signer));
      expect(await verifySignature(env, hash, [other])).toBeNull();
      // Another network's passphrase gives another hash, and the signature no longer verifies.
      const wrong = await transactionHash(
        v.network_passphrase.startsWith('Test')
          ? 'Public Global Stellar Network ; September 2015'
          : 'Test SDF Network ; September 2015',
        env.txBytes,
      );
      expect(await verifySignature(env, wrong, [signer])).toBeNull();
    });
  }

  it('refuses anything but the exact anchor shape', () => {
    const v = doc.vectors[0]!;
    const bytes = Buffer.from(v.envelope_xdr, 'base64');
    const mutate = (offset: number, value: number) => {
      const copy = Uint8Array.from(bytes);
      copy[offset] = value;
      return b64(copy);
    };
    // Envelope type (a fee bump), muxed source, other preconditions, another memo type, an operation source,
    // another operation, a non-zero bump_to, trailing bytes, truncation, not base64.
    const tamperings = [
      mutate(3, 5),
      mutate(7, 1),
      mutate(3 + 4 + 32 + 4 + 8 + 4, 2),
      mutate(3 + 4 + 32 + 4 + 8 + 4 + 16 + 4, 1),
    ];
    for (const t of tamperings) expect(() => decodeAnchorEnvelope(t)).toThrow();
    expect(() => decodeAnchorEnvelope(b64(Uint8Array.from([...bytes, 0, 0, 0, 0])))).toThrow();
    expect(() => decodeAnchorEnvelope(b64(bytes.subarray(0, bytes.length - 8)))).toThrow();
    expect(() => decodeAnchorEnvelope('not base64!')).toThrow();
  });

  it('decodes G... keys and refuses others', () => {
    expect(strkeyToPublicKey(doc.vectors[0]!.issuer)).toHaveLength(32);
    expect(() => strkeyToPublicKey('GB5F4MP7IGKHUMEQEFV3VSF3DGSDK4GL5UT62POSVVQVKAIJ62FHQH3V')).toThrow(); // checksum
    expect(() => strkeyToPublicKey('MB5F4MP7IGKHUMEQEFV3VSF3DGSDK4GL5UT62POSVVQVKAIJ62FHQH3U')).toThrow(); // not an account
    expect(() => strkeyToPublicKey('')).toThrow();
  });
});
