// The verify page's checks, run in the visitor's browser (docs/VERIFIED.md, "Verification tiers"). The file
// is hashed here and never sent anywhere: the API is asked by report ID or by hash, Horizon for the
// transaction, and our own stellar.toml for the issuer. Any failed check means "Not issued by
// ActEvidence"; a service that cannot be reached means "Could not check", never a pass. A forged API
// answer cannot win: the transaction on the network must record this file's hash, from our issuer.

import { keysValidAt, parseToml } from './toml';
import { fill, type Network, type Wording, wordingFor } from './wording';
import { base64ToBytes, decodeAnchorEnvelope, strkeyToPublicKey, transactionHash, verifySignature } from './xdr';

export interface VerifyConfig {
  /** Which network the page checks; it decides how the text names it. */
  network: Network;
  apiBase: string;
  horizonUrl: string;
  networkPassphrase: string;
  explorerTxBase: string;
  tomlUrl: string;
}
export type Fetched = { status: number; body: unknown } | 'unreachable';
export interface Deps {
  get(url: string): Promise<Fetched>;
  getText(url: string): Promise<{ status: number; text: string } | 'unreachable'>;
}
export type Outcome = 'tier1' | 'tier2' | 'pending' | 'mismatch' | 'not_issued' | 'unreachable';
export interface Check {
  text: string;
  pass: boolean;
}
export interface Result {
  outcome: Outcome;
  headline: string;
  sentence: string;
  checks: Check[];
  revoked?: string;
  erased: boolean;
  link?: string;
}

interface ApiRecord {
  publicId: string;
  sha256: string;
  status: string;
  revokedReason: string | null;
  revokedAt: string | null;
  contentErasedAt: string | null;
  anchorState: string;
  issuerAccount: string | null;
  txHash: string | null;
  ledger: number | null;
  anchoredAt: string | null;
  envelopeXdr: string | null;
}

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

function day(iso: string): string {
  const d = new Date(iso);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

function dayTime(iso: string): string {
  const d = new Date(iso);
  const hh = String(d.getUTCHours()).padStart(2, '0');
  const mm = String(d.getUTCMinutes()).padStart(2, '0');
  return `${day(iso)}, ${hh}:${mm} UTC`;
}

const hex = (b: Uint8Array) => Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
const equal = (a: Uint8Array, b: Uint8Array) => a.length === b.length && a.every((x, i) => x === b[i]);

function done(
  w: Wording,
  outcome: Outcome,
  checks: Check[],
  extra: Partial<Result> & { publicId?: string } = {},
): Result {
  const id = extra.publicId ?? '';
  const table: Record<Outcome, [string, string]> = {
    tier1: [w.tier1Headline, ''],
    tier2: [w.tier2Headline, ''],
    pending: [w.pendingHeadline, w.pending],
    mismatch: [w.mismatchHeadline, fill(w.mismatch, { public_id: id })],
    not_issued: [w.notIssuedHeadline, w.notIssued],
    unreachable: [w.unreachableHeadline, w.unreachable],
  };
  const [headline, sentence] = table[outcome];
  return { outcome, headline, sentence, checks, erased: false, ...extra, ...(extra.sentence ? {} : { sentence }) };
}

function unreachable(w: Wording): Result {
  return done(w, 'unreachable', []);
}

/** Never throws: anything unexpected is "could not check", never a pass. */
export async function verifyFile(
  file: Uint8Array,
  publicId: string | null,
  cfg: VerifyConfig,
  deps: Deps,
): Promise<Result> {
  try {
    return await check(file, publicId, cfg, deps);
  } catch {
    return unreachable(wordingFor(cfg.network));
  }
}

async function check(file: Uint8Array, publicId: string | null, cfg: VerifyConfig, deps: Deps): Promise<Result> {
  const w = wordingFor(cfg.network);
  const fileHash = new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array(file)));
  const url = publicId ? `${cfg.apiBase}/v1/verify/${publicId}` : `${cfg.apiBase}/v1/verify/by-hash/${hex(fileHash)}`;
  const found = await deps.get(url);
  if (found === 'unreachable' || found.status >= 500 || found.status === 429) return unreachable(w);
  if (found.status !== 200) return done(w, 'not_issued', [{ text: w.checks.recordFail, pass: false }]);
  const rec = found.body as ApiRecord;
  const checks: Check[] = [{ text: w.checks.recordPass, pass: true }];
  const common: Partial<Result> & { publicId: string } = {
    publicId: rec.publicId,
    erased: Boolean(rec.contentErasedAt),
    ...(rec.status === 'revoked' && rec.revokedAt
      ? { revoked: fill(w.revoked, { date: day(rec.revokedAt), reason: rec.revokedReason ?? '' }) }
      : {}),
  };
  if (rec.sha256 !== hex(fileHash)) {
    checks.push({ text: w.checks.fingerprintFail, pass: false });
    return done(w, 'mismatch', checks, common);
  }
  checks.push({ text: w.checks.fingerprintPass, pass: true });
  if (rec.anchorState !== 'confirmed' || !rec.txHash || !rec.issuerAccount || !rec.ledger || !rec.anchoredAt) {
    return done(w, 'pending', checks, common);
  }
  const link = `${cfg.explorerTxBase}${rec.txHash}`;
  const tomlAnswer = await deps.getText(cfg.tomlUrl);
  if (tomlAnswer === 'unreachable' || tomlAnswer.status !== 200) return unreachable(w);
  const ours = parseToml(tomlAnswer.text);
  const listed = ours.accounts.includes(rec.issuerAccount);

  const tx = await deps.get(`${cfg.horizonUrl}/transactions/${rec.txHash}`);
  if (tx === 'unreachable' || (tx.status >= 500 && tx.status !== 501) || tx.status === 429) return unreachable(w);

  if (tx.status === 200) {
    // Tier 1: straight from the network.
    const t = tx.body as {
      hash?: string;
      successful?: boolean;
      source_account?: string;
      memo_type?: string;
      memo?: string;
      ledger?: number;
      created_at?: string;
    };
    const onChain = t.hash === rec.txHash && t.successful === true && typeof t.created_at === 'string';
    checks.push({ text: onChain ? w.checks.transactionPass : w.checks.transactionFail, pass: onChain });
    const issuerOk = t.source_account === rec.issuerAccount;
    checks.push({ text: issuerOk ? w.checks.issuerPass : w.checks.issuerFail, pass: issuerOk });
    let memoOk: boolean;
    try {
      memoOk = t.memo_type === 'hash' && typeof t.memo === 'string' && equal(base64ToBytes(t.memo), fileHash);
    } catch {
      memoOk = false;
    }
    checks.push({ text: memoOk ? w.checks.memoPass : w.checks.memoFail, pass: memoOk });
    checks.push({ text: listed ? w.checks.listedPass : w.checks.listedFail, pass: listed });
    if (!checks.every((c) => c.pass)) return done(w, 'not_issued', checks, { ...common, link });
    const sentence = fill(w.tier1, {
      public_id: rec.publicId,
      'date, UTC': dayTime(t.created_at!),
      ledger: String(t.ledger),
    });
    return done(w, 'tier1', checks, { ...common, link, sentence });
  }

  // Not served by Horizon: is the ledger outside what Horizon keeps, or is the transaction missing?
  const root = await deps.get(`${cfg.horizonUrl}/`);
  if (root === 'unreachable' || root.status !== 200) return unreachable(w);
  const elder = (root.body as { history_elder_ledger?: number }).history_elder_ledger ?? 0;
  if (tx.status !== 410 && rec.ledger >= elder) {
    checks.push({ text: w.checks.transactionFail, pass: false });
    return done(w, 'not_issued', checks, { ...common, link });
  }

  // Tier 2: the envelope from our records, checked here, signature included.
  checks.push({ text: w.checks.transactionOld, pass: true });
  let signedBy: Uint8Array | null = null;
  let issuerOk = false;
  let memoOk = false;
  let hashOk = false;
  try {
    const env = decodeAnchorEnvelope(rec.envelopeXdr ?? '');
    const hash = await transactionHash(cfg.networkPassphrase, env.txBytes);
    hashOk = hex(hash) === rec.txHash;
    const issuer = strkeyToPublicKey(rec.issuerAccount);
    issuerOk = equal(env.source, issuer);
    memoOk = equal(env.memoHash, fileHash);
    const keys = [issuer, ...keysValidAt(ours.anchorKeys, rec.anchoredAt).map(strkeyToPublicKey)];
    signedBy = hashOk ? await verifySignature(env, hash, keys) : null;
  } catch {
    // Not our anchor shape: every check below fails.
  }
  if (!hashOk) checks.push({ text: w.checks.transactionFail, pass: false });
  checks.push({ text: issuerOk ? w.checks.issuerPass : w.checks.issuerFail, pass: issuerOk });
  checks.push({ text: memoOk ? w.checks.memoPass : w.checks.memoFail, pass: memoOk });
  checks.push({
    text: signedBy ? w.checks.signaturePass : w.checks.signatureFail,
    pass: Boolean(signedBy),
  });
  checks.push({ text: listed ? w.checks.listedPass : w.checks.listedFail, pass: listed });
  if (!checks.every((c) => c.pass)) return done(w, 'not_issued', checks, { ...common, link });
  const elderLedger = await deps.get(`${cfg.horizonUrl}/ledgers/${elder}`);
  if (elderLedger === 'unreachable' || elderLedger.status !== 200) return unreachable(w);
  const windowStart = (elderLedger.body as { closed_at?: string }).closed_at ?? '';
  const sentence = fill(w.tier2, {
    public_id: rec.publicId,
    'date, UTC': dayTime(rec.anchoredAt),
    'window start': day(windowStart),
    link,
  });
  return done(w, 'tier2', checks, { ...common, link, sentence });
}
