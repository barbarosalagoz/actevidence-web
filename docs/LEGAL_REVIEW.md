# Legal pages: review status and open questions

A note for the owner and their lawyer. It records what is published, what changed, and what still needs a
legal decision. It contains no legal conclusions.

## Status

The Turkish privacy notice (`/tr/gizlilik/`), cookies page (`/tr/cerezler/`) and künye (`/tr/kunye/`)
are dated 30 September 2026. They are translations of the English pages (`/privacy/`, `/cookies/`,
`/imprint/`), paragraph by paragraph, with nothing added and nothing removed.

**They have NOT yet been reviewed by a lawyer.** A lawyer review follows.

The English terms draft source is retained privately in this repository as
`web/pages/terms/DraftPage.tsx` and `web/pages/terms/draftConfig.ts`. The page is unregistered and excluded
from generated public output, including HTML, pageContext JSON, route metadata and bundled draft text;
`/terms/` and direct draft artifacts must return 404. All four existing counsel placeholders remain
unresolved. This technical exclusion implies no legal approval and resolves none of the questions
below. Current release decisions, including whether an inquiry-only launch can proceed with terms
unpublished, remain open in the [owner decision register](../PRE_LAUNCH_OWNER_DECISIONS.md).

## What changed on 30 September 2026

Our email moved from mailbox.org to Google Workspace. One sentence in the privacy notice changed; nothing
else in the wording did.

Removed (English):

> Our email is hosted by mailbox.org (Heinlein Hosting GmbH) in Germany, which processes it on our behalf.

Now used (English, `/privacy/`):

> Our email runs on Google Workspace. Google processes it on our behalf as our processor, and may store and
> process it on servers outside Türkiye and outside the European Union.

Now used (Turkish, `/tr/gizlilik/`):

> E-postalarımız Google Workspace üzerinden çalışır. Google bu verileri veri işleyen sıfatıyla bizim
> adımıza işler. Verileri Türkiye ve Avrupa Birliği dışındaki sunucularda saklayabilir ve işleyebilir.

The sentence deliberately names no Google legal entity, no transfer mechanism and no legal basis. Those are
for the lawyer to decide (see below).

The "Last updated" date is 30 September 2026 on the English privacy notice and on the three Turkish pages.
The English cookies page and imprint keep 26 September 2026: their wording did not change.

## 2 October 2026: draft notice for the lead-forms phase

`docs/legal/PRIVACY_NOTICE_DRAFT_EN.md` is the English privacy notice the site will need when the contact
form and the website-scan request go live. It is a review document, not a page: nothing on the live site
changed, and it does not block deployments. It was drafted on the `site-trust` branch (PR #10) and carried
over with these changes: the AI assistant purpose and the Anthropic processor are left out (the assistant
is a separate decision, PR #17); email is Google Workspace, listed as a processor and under international
transfers; `/legal/` was not added, the künye/imprint stays as it is.

It adds what the published notice does not have: an Article 27 EU-representative section, one section per
purpose (review requests, scan requests, findings and reports, security logging) with data, lawful basis,
retention and recipients, backups, the processor list (Hetzner, Cloudflare, Google, Tailscale,
Healthchecks.io, GitHub), international transfers including remote access from Türkiye, a KVKK section,
automated decisions, and the right to complain.

Every open decision is a `[TO COMPLETE · counsel]` or `[TO COMPLETE · owner]` marker: 13 in total, 9 for
counsel and 4 for the owner, listed at the end of the draft with a note in Turkish per marker. Open
questions 1 and 2 above (the Google entity, the transfer mechanism) are markers 8 and 11 there. The
Turkish twin (`/tr/gizlilik/`) is written once the English text is approved.

**Standing rule, unchanged:** the published notice (English and Turkish) must be replaced by the approved
version of this draft **before** `PUBLIC_ENV__CONTACT_FORM=1` is deployed.

## Open questions for the lawyer

1. **Google as processor.** Which Google entity is our contracting party for Google Workspace, and how
   should the notice name it?
2. **Processing outside Türkiye and the EU.** Which transfer mechanism applies, and what wording should
   the notice use for it, in English and in Turkish?
3. **KVKK "aydınlatma metni".** Does the Turkish page need to be a KVKK "aydınlatma metni", with legal
   bases, retention and the data subject application route? The current Turkish page has none of these,
   because the English notice does not have them.
4. **Künye fields.** Does the künye need more fields: trade registry number, tax office, KEP address,
   phone, responsible person? These fields were left out because we do not have them yet. The künye shows
   only the brand sentence, company name, registered address, MERSİS number and email.

## Standing rule: contact form

The privacy text describes the site as it is deployed today: static pages, no form, no API. The privacy
text (English and Turkish) must be updated **before** the contact form is switched on
(`PUBLIC_ENV__CONTACT_FORM=1`).

## Where the text lives

| Page | English | Turkish |
|---|---|---|
| Privacy notice | `web/pages/privacy/+Page.tsx` | `web/pages/tr/gizlilik/+Page.tsx` |
| Cookies | `web/pages/cookies/+Page.tsx` | `web/pages/tr/cerezler/+Page.tsx` |
| Imprint / Künye | `web/pages/imprint/+Page.tsx` | `web/pages/tr/kunye/+Page.tsx` |
| Privacy notice, draft for the lead-forms phase (not published) | `docs/legal/PRIVACY_NOTICE_DRAFT_EN.md` | not yet written |

Each Turkish page is a separate file, so a change to one language must be made in the other as well.
Company facts (name, address, MERSİS number, email) come from `web/src/config/site.ts`.
