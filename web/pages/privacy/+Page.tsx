import type { ReactNode } from 'react';
import { LegalEntityLine } from '@/components/legal/LegalEntityLine';
import { LegalLayout } from '@/components/layout/LegalLayout';
import { Placeholder } from '@/components/ui/Placeholder';
import { site } from '@/config/site';
import s from './page.module.css';

const mail = <a href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>;

function Purpose({
  id,
  title,
  intro,
  data,
  basis,
  retention,
  recipients,
}: {
  id: string;
  title: string;
  intro: ReactNode;
  data: ReactNode;
  basis: ReactNode;
  retention: ReactNode;
  recipients: ReactNode;
}) {
  return (
    <section aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      <p>{intro}</p>
      <dl className={s.facts}>
        <div>
          <dt>Data</dt>
          <dd>{data}</dd>
        </div>
        <div>
          <dt>Lawful basis</dt>
          <dd>{basis}</dd>
        </div>
        <div>
          <dt>How long we keep it</dt>
          <dd>{retention}</dd>
        </div>
        <div>
          <dt>Who receives it</dt>
          <dd>{recipients}</dd>
        </div>
      </dl>
    </section>
  );
}

export default function Page() {
  return (
    <LegalLayout title="Privacy notice" updated="2026-09-25">
      <h2>Who is responsible</h2>
      <p>
        The controller of personal data processed through this website is <LegalEntityLine />. ActEvidence is a trading
        name of this company. Contact for all privacy questions: {mail}.
      </p>

      <h2>Representative in the European Union</h2>
      <p>
        The controller is established outside the European Union. Under Article 27 of the General Data Protection
        Regulation (GDPR), a controller outside the EU that offers services to people in the EU may need to appoint a
        representative in the EU. Whether this applies, and who the representative is, must be decided by counsel.
      </p>
      <p>
        <Placeholder
          owner="counsel"
          label="EU representative under GDPR Article 27: whether one is required, and if so its name, address and contact details"
        />
      </p>

      <h2>What we process and why</h2>
      <p>
        We do not use analytics or advertising tools, and we do not sell personal data or share it for marketing. Our
        database and application server are hosted in the European Union. Every automatic deletion described below is
        recorded in an audit log that contains identifiers only, no personal data.
      </p>

      <Purpose
        id="purpose-review"
        title="Review and workshop requests"
        intro="When you send a request through the contact form, we use your details to reply and to discuss a possible review or workshop."
        data={
          <>
            Name, work email, company, company website, the AI product or system, where users encounter it, target
            markets, your message, and the time and version of your consent confirmation. A keyed hash of your IP
            address (never the address itself) for rate limiting. You don't have to use the form; if you do, we need
            your name, email, company and message to reply.
          </>
        }
        basis={
          <Placeholder owner="counsel" label="Lawful basis for review and workshop requests (GDPR Article 6(1))" />
        }
        retention="12 months after your last contact with us if no engagement follows. If you become a client, for the contract term plus 12 months."
        recipients="ActEvidence staff. Hetzner (hosting). Cloudflare (website delivery and spam protection). mailbox.org sends us a notification that a request arrived; it contains a reference number only, none of your details."
      />

      <Purpose
        id="purpose-scan"
        title="Website scan requests"
        intro="When you ask us to scan a website for AI transparency signals, we use the request to approve, run and report on the scan."
        data="The website address to scan, your contact email, the time of your consent, a keyed hash of your IP address, and a hash of the status link we give you (never the link itself)."
        basis={<Placeholder owner="counsel" label="Lawful basis for website scan requests (GDPR Article 6(1))" />}
        retention="6 months after the request is closed if no engagement follows. If it is part of an engagement, for the contract term plus 12 months."
        recipients="ActEvidence staff. Hetzner (hosting). mailbox.org sends us a notification with a reference number only."
      />

      <Purpose
        id="purpose-reports"
        title="Findings and reports"
        intro="A scan produces findings about the scanned website. A person reviews every finding before anything is released, and a report is released to the client only after a person approves it."
        data="Findings about the scanned website, and cropped screenshots of its chat or AI features. Before a screenshot is saved, every image in it is blacked out and staff names shown in a chat greeting are masked, so that it contains no personal data of the website's staff. Reviewer names and notes."
        basis={
          <Placeholder owner="counsel" label="Lawful basis for findings, evidence and reports (GDPR Article 6(1))" />
        }
        retention="Deleted together with the scan request they belong to: 6 months after closure, or the contract term plus 12 months for clients."
        recipients="ActEvidence staff. Hetzner (hosting). The client who requested the review."
      />

      <Purpose
        id="purpose-assistant"
        title="The AI assistant"
        intro={
          <>
            The website has an AI assistant that answers questions about ActEvidence using this website's published
            content. See <a href="/assistant/how-it-works/">how our assistant works</a>. Please do not share personal or
            confidential information with it.
          </>
        }
        data="The messages you type and the assistant's replies, while the conversation is open. A spam-protection check before the first message. A keyed hash of your IP address for rate limiting. We do not store conversations: we keep only daily counts (number of conversations, messages and tokens, and error codes), which contain no personal data."
        basis={<Placeholder owner="counsel" label="Lawful basis for the AI assistant (GDPR Article 6(1))" />}
        retention={
          <>
            We do not keep conversations. The conversation lives only in your browser tab and disappears when you close
            it. Rate-limit counters are deleted after one day. Daily counts contain no personal data.{' '}
            <Placeholder
              owner="owner"
              label="Anthropic's retention period for API inputs and outputs under our account's terms"
            />
          </>
        }
        recipients="Anthropic, which provides the AI model: your messages are sent to it to generate each reply. Cloudflare (spam protection). Hetzner (hosting)."
      />

      <Purpose
        id="purpose-security"
        title="Security and operation of the website"
        intro="To deliver the website, keep it available and protect it from abuse."
        data="Technical request data such as time, requested route, response status and a request identifier. Rate-limit counters keyed by a keyed hash of your IP address. Cloudflare processes IP addresses and browser signals to deliver the website and to run its spam protection (Turnstile)."
        basis={
          <Placeholder owner="counsel" label="Lawful basis for security and operations logging (GDPR Article 6(1))" />
        }
        retention={
          <>
            Server logs: 30 days. Rate-limit counters: 1 day. The audit log, which holds identifiers only, is kept for
            24 months. <Placeholder owner="owner" label="Cloudflare's retention of request logs for this website" />
          </>
        }
        recipients="Hetzner (hosting). Cloudflare (website delivery, spam protection and the secure tunnel to our server)."
      />

      <h3>Backups</h3>
      <p>
        Our database is backed up daily. Backups are encrypted before they leave our server and are stored with
        Cloudflare R2 in its EU jurisdiction. We keep four weekly backup cycles, so a deleted record is gone from every
        backup within about five weeks.
      </p>

      <h2>Service providers and where your data goes</h2>
      <p>These providers process data on our behalf, under a data processing agreement.</p>
      <dl className={s.facts}>
        <div>
          <dt>Hetzner</dt>
          <dd>
            Hosting of our application server and database, in a data centre in the European Union.{' '}
            <Placeholder owner="owner" label="Hetzner data centre location chosen for the server" />
          </dd>
        </div>
        <div>
          <dt>Cloudflare</dt>
          <dd>
            Website delivery (content delivery network), spam protection (Turnstile), the secure tunnel from the
            internet to our server, and encrypted backup storage (R2, EU jurisdiction). Cloudflare runs a global
            network, so data can be processed outside the EU.
          </dd>
        </div>
        <div>
          <dt>mailbox.org</dt>
          <dd>
            Our email: the {site.contactEmail} mailbox, and the notifications our server sends us when a request
            arrives. Germany.{' '}
            <Placeholder
              owner="owner"
              label="mailbox.org operator's legal name and address, from its data processing agreement"
            />
          </dd>
        </div>
        <div>
          <dt>Anthropic</dt>
          <dd>
            The AI model behind the website assistant. Messages typed into the assistant are sent to Anthropic in the
            United States.
          </dd>
        </div>
        <div>
          <dt>Tailscale</dt>
          <dd>
            Private network that lets our staff reach the server. It handles the staff devices' network details, not
            visitor or client data.
          </dd>
        </div>
        <div>
          <dt>Healthchecks.io</dt>
          <dd>Monitoring that alerts us when the server or backups stop working. It receives no personal data.</dd>
        </div>
        <div>
          <dt>GitHub</dt>
          <dd>Hosts our source code and software images. It receives no visitor or client data.</dd>
        </div>
      </dl>
      <p>
        <Placeholder
          owner="owner"
          label="Legal name and address of each provider above, taken from its data processing agreement"
        />
      </p>

      <h2>International transfers</h2>
      <p>
        Some providers above process data outside the European Economic Area, and our staff may access data hosted in
        the EU remotely from Türkiye, which is a third country under the GDPR. The safeguards for each transfer must be
        decided by counsel.
      </p>
      <p>
        <Placeholder
          owner="counsel"
          label="Transfer mechanism for remote access from Türkiye to EU-hosted data (for example an adequacy decision, standard contractual clauses or another Article 46 safeguard)"
        />
      </p>
      <p>
        <Placeholder
          owner="counsel"
          label="Transfer mechanism for each provider that processes data outside the EEA (Cloudflare, Anthropic, Tailscale, GitHub)"
        />
      </p>

      <h2>Turkish data protection law</h2>
      <p>
        <Placeholder
          owner="counsel"
          label="Whether and how Turkish Law No. 6698 on the Protection of Personal Data (KVKK) applies and must appear in this notice"
        />
      </p>

      <h2>Automated decisions</h2>
      <p>
        We make no decisions about you by automated means. The AI assistant only answers questions; it does not assess
        or decide anything about you. Scan findings are reviewed by a person before they are used.
      </p>

      <h2>Your rights</h2>
      <p>Under the GDPR you have the right to:</p>
      <ul>
        <li>access the personal data we hold about you and receive a copy;</li>
        <li>have inaccurate data corrected;</li>
        <li>have your data deleted;</li>
        <li>restrict how we use your data;</li>
        <li>receive data you gave us in a portable format;</li>
        <li>object to processing based on legitimate interests;</li>
        <li>
          withdraw consent at any time, where processing is based on consent, without affecting earlier processing.
        </li>
      </ul>
      <p>
        To exercise any of these rights, write to {mail}. We may ask you to confirm your identity. We reply within one
        month.
      </p>
      <p>
        You also have the right to lodge a complaint with a data protection supervisory authority, in particular in the
        EU country where you live, where you work or where you believe the infringement took place.
      </p>
      <p>
        <Placeholder
          owner="counsel"
          label="Competent or lead supervisory authority for the controller, if any, and its contact details"
        />
      </p>

      <h2>Cookies</h2>
      <p>
        This website sets no analytics or advertising cookies. The full, measured list of what is stored in your browser
        is on the <a href="/cookies/">cookies page</a>.
      </p>

      <h2>Changes</h2>
      <p>
        We will update this notice when our processing changes and show the date of the latest version on this page.
      </p>
    </LegalLayout>
  );
}
