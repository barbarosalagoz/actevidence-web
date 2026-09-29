import { useState, useSyncExternalStore } from 'react';
import { PageHero } from '@/components/layout/PageHero';
import { type Result, verifyFile } from '@/verify/checks';
import { buildEnv, verifyConfig } from '@/verify/config';
import { browserDeps } from '@/verify/fetch';
import { fill, wording } from '@/verify/wording';
import s from './page.module.css';

const MAX_BYTES = 25 * 1024 * 1024;
const ID = /^[0-9abcdefghjkmnpqrstvwxyz]{12}$/;

/** The report ID from /verify/<id> or /verify/?id=<id>; null when absent or malformed. */
const noSubscription = () => () => {};

function reportId(): string | null {
  const fromPath = window.location.pathname.match(/^\/verify\/([^/]+)\/?$/)?.[1] ?? null;
  const id = fromPath ?? new URLSearchParams(window.location.search).get('id');
  return id && ID.test(id) ? id : null;
}

export default function Page() {
  // null while prerendering; the address's report ID in the browser.
  const id = useSyncExternalStore(noSubscription, reportId, () => null);
  const [state, setState] = useState<'idle' | 'checking' | 'too_large' | 'done'>('idle');
  const [result, setResult] = useState<Result | null>(null);

  async function check(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setState('too_large');
      setResult(null);
      return;
    }
    setState('checking');
    setResult(null);
    const bytes = new Uint8Array(await file.arrayBuffer());
    setResult(await verifyFile(bytes, id, verifyConfig(buildEnv()), browserDeps));
    setState('done');
  }

  return (
    <>
      <PageHero eyebrow={wording.testnet} title={wording.title} lede={wording.intro} />
      <div className={`container ${s.verify}`}>
        {id && <p className={s.report}>{fill(wording.reportLine, { public_id: id })}</p>}
        <noscript>
          <p>{wording.noScript}</p>
        </noscript>
        <form
          className={s.form}
          onSubmit={(e) => {
            e.preventDefault();
            const input = e.currentTarget.elements.namedItem('report') as HTMLInputElement;
            void check(input.files?.[0]);
          }}
        >
          <label htmlFor="report">{wording.chooseFile}</label>
          <input
            id="report"
            name="report"
            type="file"
            accept="application/pdf,.pdf"
            required
            aria-describedby="report-help"
          />
          <p id="report-help" className={s.help}>
            {wording.privacy} {wording.sizeLimit}
          </p>
          <button type="submit" className="btn btn--primary" disabled={state === 'checking'}>
            {state === 'checking' ? wording.checking : wording.check}
          </button>
        </form>
        <div aria-live="polite" className={s.result}>
          {state === 'too_large' && <p role="alert">{wording.tooLarge}</p>}
          {result && <Outcome result={result} />}
        </div>
      </div>
    </>
  );
}

function Outcome({ result }: { result: Result }) {
  const good = result.outcome === 'tier1' || result.outcome === 'tier2';
  return (
    <section aria-labelledby="result-title" className={good ? s.good : s.bad} data-outcome={result.outcome}>
      {result.revoked && (
        <p className={s.revoked} role="alert">
          <strong>{wording.revokedHeadline}</strong> {result.revoked}
        </p>
      )}
      <h2 id="result-title">{result.headline}</h2>
      {result.sentence && <p>{result.sentence}</p>}
      {result.erased && <p>{wording.erased}</p>}
      {result.checks.length > 0 && (
        <>
          <h3>{wording.checksHeading}</h3>
          <ul className={s.checks}>
            {result.checks.map((c) => (
              <li key={c.text} data-pass={c.pass}>
                <strong>{c.pass ? wording.passed : wording.failed}:</strong> {c.text}
              </li>
            ))}
          </ul>
        </>
      )}
      {result.link && (
        <p>
          <a href={result.link} rel="noopener noreferrer" target="_blank">
            {wording.viewOnStellarExpert}
          </a>
        </p>
      )}
    </section>
  );
}
