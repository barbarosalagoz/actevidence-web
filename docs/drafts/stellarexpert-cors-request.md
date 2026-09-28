# Draft: CORS request to StellarExpert

**Status:** draft for the owner to send. Not sent. Find the current contact address on stellar.expert
(site footer or their GitHub organisation) before sending. Whatever the answer, StellarExpert stays a
fallback only (docs/VERIFIED.md, "Verification tiers").

---

**Subject:** Request to allow actevidence.tech on the StellarExpert API CORS allowlist

Hello StellarExpert team,

Thank you for StellarExpert. We use it as the explorer link for every transaction we record, and it is
the clearest way for people to inspect a Stellar transaction themselves.

I run ActEvidence (https://actevidence.tech), a small EU-based service that issues evidence reports about
AI transparency obligations. We record the SHA-256 of each final report PDF on the Stellar public network
as the memo hash of a no-op transaction from our issuer account. A public page on our site lets anyone
drop a report PDF into their browser; the browser hashes it locally and checks the matching transaction
itself.

For recent transactions the browser queries SDF's Horizon directly. For transactions older than Horizon's
one-year window, we would like the browser to look up the transaction by hash on StellarExpert, for
example:

    GET https://api.stellar.expert/explorer/public/tx/{hash}

Today requests from our origin receive `403`, while the same request from `https://stellar.expert` or
without an `Origin` header succeeds, so we assume there is an origin allowlist. Would you consider adding
these origins?

- `https://actevidence.tech` (production)
- `https://preview.actevidence.tech` (staging, only while we test)

What to expect from us:

- Very low volume: one lookup per verification, started by a person dropping a PDF on the page; no
  crawling, no background polling, no mirroring of your data; at most one retry.
- A visible "View on StellarExpert" link next to each result.
- If you prefer, we are glad to use a different endpoint, send an identifying header, or use an API key
  kept server-side instead; and we will follow any terms you set.

If this endpoint is not meant for third-party use, a short note saying so would help us just as much; we
will then not rely on it.

Thank you for considering it.

Kind regards,
Barbaros Emre Alagöz
ActEvidence · https://actevidence.tech · hello@actevidence.tech
