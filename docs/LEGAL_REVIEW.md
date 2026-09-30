# Legal pages: review status and open questions

A note for the owner and their lawyer. It records what is published, what changed, and what still needs a
legal decision. It contains no legal conclusions.

## Status

The Turkish privacy notice (`/tr/gizlilik/`), cookies page (`/tr/cerezler/`) and künye (`/tr/kunye/`)
were published on 30 September 2026. They are translations of the English pages (`/privacy/`, `/cookies/`,
`/imprint/`), paragraph by paragraph, with nothing added and nothing removed.

**They have NOT yet been reviewed by a lawyer.** A lawyer review follows.

The English Terms page (`/terms/`) is a separate, unlisted draft and is not part of this note.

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

Each Turkish page is a separate file, so a change to one language must be made in the other as well.
Company facts (name, address, MERSİS number, email) come from `web/src/config/site.ts`.
