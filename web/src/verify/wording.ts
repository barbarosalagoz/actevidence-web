// Every sentence the verify page shows, verbatim from docs/VERIFIED.md ("What we can and cannot claim" and
// "Verify page text"). tests/verify-wording.test.ts fails if one of these is not in that document, or if a
// banned phrase appears. Placeholders in braces are filled in by the page.

export const wording = {
  title: 'Verify an ActEvidence report',
  intro: 'Check that a report PDF is the one ActEvidence issued, and when its fingerprint was recorded.',
  testnet: 'Test network: this page checks records on the Stellar test network.',
  reportLine: 'Report {public_id}',
  chooseFile: 'Choose the report PDF',
  privacy: "Your browser computes the file's fingerprint itself. The file never leaves your device.",
  sizeLimit: 'Files up to 25 MB.',
  tooLarge: 'This file is larger than 25 MB. ActEvidence reports are smaller.',
  check: 'Check the file',
  checking: 'Checking…',
  noScript: 'This check runs in your browser and needs JavaScript.',
  checksHeading: 'What was checked',
  viewOnStellarExpert: 'View the transaction on StellarExpert',

  // Result headlines and sentences.
  tier1Headline: 'Verified on the Stellar network',
  tier1:
    "This PDF is identical to the file ActEvidence issued as report {public_id}. Its fingerprint (SHA-256) was recorded on the Stellar public network by ActEvidence's issuer account on {date, UTC} (ledger {ledger}). Your browser checked this directly against the network; the file never left your device.",
  tier2Headline: 'Signature verified; network record from ActEvidence',
  tier2:
    "This PDF is identical to the file ActEvidence issued as report {public_id}. Your browser verified that one of ActEvidence's signing keys signed this fingerprint for the Stellar public network. The date ({date, UTC}), the transaction's inclusion on the network, and which signing keys were in use before {window start} come from ActEvidence's records: this record is older than the public network service your browser can query directly. You can confirm it yourself on StellarExpert: {link}.",
  revoked: 'ActEvidence revoked this report on {date}: {reason}',
  revokedHeadline: 'Revoked',
  pendingHeadline: 'Not yet recorded',
  pending:
    'ActEvidence has issued this report, but its fingerprint is not recorded on the network yet. Try again in a few minutes.',
  mismatchHeadline: 'Does not match',
  mismatch: 'This file is not the report ActEvidence issued as {public_id}.',
  notIssuedHeadline: 'Not issued by ActEvidence',
  notIssued: 'No report issued by ActEvidence matches this file.',
  unreachableHeadline: 'Could not check',
  unreachable: 'The network service could not be reached. Nothing was verified; try again later.',
  erased: 'The issuer no longer holds a copy of this report',

  // One line per check, passed or failed.
  checks: {
    fingerprintPass: "The file's fingerprint matches the issued report.",
    fingerprintFail: "The file's fingerprint does not match the issued report.",
    recordPass: "ActEvidence's records list this report.",
    recordFail: "ActEvidence's records do not list this report.",
    transactionPass: 'Your browser found the transaction on the Stellar public network.',
    transactionOld: 'The transaction is older than the public network service your browser can query directly.',
    transactionFail: 'The transaction on the network is not the one ActEvidence recorded.',
    issuerPass: "The transaction was made by ActEvidence's issuer account.",
    issuerFail: "The transaction was not made by ActEvidence's issuer account.",
    memoPass: "The transaction records this file's fingerprint.",
    memoFail: 'The transaction records a different fingerprint.',
    listedPass: 'actevidence.tech lists this issuer account.',
    listedFail: 'actevidence.tech does not list this issuer account.',
    signaturePass: "Your browser verified the signature with one of ActEvidence's signing keys.",
    signatureFail: "The signature does not verify with ActEvidence's signing keys.",
  },
  passed: 'Passed',
  failed: 'Failed',
} as const;

type Widen<T> = { [K in keyof T]: T[K] extends string ? string : Widen<T[K]> };
export type Wording = Widen<typeof wording>;
export type Network = 'testnet' | 'public';

/**
 * On the test network, every sentence that names the network says "Stellar test network" instead
 * (docs/VERIFIED.md, "Test network variants"). The public network keeps the approved text above.
 */
const testnetVariants = {
  tier1Headline: 'Verified on the Stellar test network',
  tier1:
    "This PDF is identical to the file ActEvidence issued as report {public_id}. Its fingerprint (SHA-256) was recorded on the Stellar test network by ActEvidence's issuer account on {date, UTC} (ledger {ledger}). Your browser checked this directly against the network; the file never left your device.",
  tier2:
    "This PDF is identical to the file ActEvidence issued as report {public_id}. Your browser verified that one of ActEvidence's signing keys signed this fingerprint for the Stellar test network. The date ({date, UTC}), the transaction's inclusion on the network, and which signing keys were in use before {window start} come from ActEvidence's records: this record is older than the Stellar test network service your browser can query directly. You can confirm it yourself on StellarExpert: {link}.",
  checks: {
    transactionPass: 'Your browser found the transaction on the Stellar test network.',
    transactionOld: 'The transaction is older than the Stellar test network service your browser can query directly.',
  },
};

/** The page's text for the network it checks. */
export function wordingFor(network: Network): Wording {
  if (network === 'public') return wording;
  return { ...wording, ...testnetVariants, checks: { ...wording.checks, ...testnetVariants.checks } };
}

/** Fills `{name}` placeholders. Unknown placeholders are left as they are. */
export function fill(template: string, values: Record<string, string>): string {
  return template.replace(/\{([^}]+)\}/g, (all, name: string) => values[name] ?? all);
}

/** Every sentence, flattened (for the tests); both networks unless one is given. */
export function allWording(w?: Wording): string[] {
  const out: string[] = [];
  const walk = (v: unknown) => {
    if (typeof v === 'string') out.push(v);
    else if (v && typeof v === 'object') Object.values(v).forEach(walk);
  };
  if (w) walk(w);
  else [wording, testnetVariants].forEach(walk);
  return out;
}
