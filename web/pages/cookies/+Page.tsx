import { LegalLayout } from '@/components/layout/LegalLayout';
import { Placeholder } from '@/components/ui/Placeholder';
import { measuredOn, storageInventory, type StorageKind } from '@/content/storage-inventory';
import { formatDate } from '@/lib/dates';
import s from './page.module.css';

const KIND: Record<StorageKind, string> = {
  cookie: 'Cookie',
  localStorage: 'Local storage',
  sessionStorage: 'Session storage',
  indexedDB: 'IndexedDB database',
  cacheStorage: 'Cache storage',
};

export default function Page() {
  return (
    <LegalLayout title="Cookies" updated={measuredOn}>
      <h2>Summary</h2>
      <p>
        <strong>This website uses no analytics cookies and no advertising cookies.</strong> It does not track you, and
        ActEvidence itself stores nothing in your browser: no cookies, no local storage, no session storage and no
        databases. The AI assistant keeps your conversation in the open tab only.
      </p>
      <p>
        The only item stored in your browser comes from Cloudflare’s spam check, and only once you start the contact
        form or open the AI assistant. It is listed below.
      </p>

      <h2>How this list is made</h2>
      <p>
        We measure it. An automated test loads every page of this website, sends the contact form and has a conversation
        with the AI assistant, then records every cookie and every local storage, session storage, IndexedDB and cache
        storage entry set by this website or by any third party. The test fails if anything appears that is not on this
        page, or anything that is not strictly necessary, so this page cannot fall out of date. Last measured{' '}
        {formatDate(measuredOn)}.
      </p>

      <h2>What is stored</h2>
      {storageInventory.map((e) => (
        <section key={`${e.kind}-${e.name}`} aria-labelledby={`storage-${e.name}`}>
          <h3 id={`storage-${e.name}`} className="mono">
            {e.name}
          </h3>
          <dl className={s.facts}>
            <div>
              <dt>Type</dt>
              <dd>{KIND[e.kind]}</dd>
            </div>
            <div>
              <dt>Set by</dt>
              <dd>{e.setBy}</dd>
            </div>
            <div>
              <dt>Purpose</dt>
              <dd>{e.purpose}</dd>
            </div>
            <div>
              <dt>When</dt>
              <dd>{e.where}</dd>
            </div>
            <div>
              <dt>How long</dt>
              <dd>{e.duration}</dd>
            </div>
            <div>
              <dt>Strictly necessary</dt>
              <dd>
                {e.strictlyNecessary ? 'Yes: part of the spam protection for the service you asked to use.' : 'No'}
              </dd>
            </div>
          </dl>
        </section>
      ))}
      <p>
        <Placeholder
          owner="owner"
          label="Cloudflare's own description and lifetime of the cf.turnstile.u entry (not in Cloudflare's public documentation; ask Cloudflare)"
        />
      </p>
      <p>
        <Placeholder
          owner="counsel"
          label="Confirm that Cloudflare Turnstile's storage is strictly necessary, so it needs no consent under the ePrivacy rules"
        />
      </p>

      <h2>No consent banner</h2>
      <p>
        Because everything listed is strictly necessary for the service you ask to use, this website shows no cookie
        banner. If we ever want to add anything that is not strictly necessary, it will stay blocked until you opt in,
        and this page will be updated first.
      </p>
      <p>
        Cloudflare also delivers this website. Depending on its security settings, Cloudflare can set its own security
        cookies on the live website; our measurement of the live website is listed here as soon as it is available.
      </p>
      <p>
        <Placeholder
          owner="owner"
          label="Run the storage inventory against the live website (workflow storage-inventory-live) and list any Cloudflare edge cookies it finds"
        />
      </p>

      <h2>More information</h2>
      <p>
        How we handle personal data is described in the <a href="/privacy/">privacy notice</a>.
      </p>
    </LegalLayout>
  );
}
