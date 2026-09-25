# Instaward pivot research: licence evidence layer for AI crawlers

Research date: 2026-09-25. This is desk research only. It is not legal advice. Items marked **(unverified)** could not be confirmed from a primary source.

"Instaward" here refers to the Stellar Community Fund (SCF) Instaward track, the ambassador-recommended award of up to $15K that replaced Kickstart. It is not a proposed product name: `instaward.com` belongs to a Swedish company (see §9).

## 0. Summary

| Question | Answer |
|---|---|
| Is pay-per-crawl over x402 a differentiator? | **No.** Confirmed. Cloudflare, Stellar's own x402 stack and individual developers already cover it, and paid crawls barely happen (§4). |
| Is the licence evidence layer already taken? | **Partly.** Signed access receipts exist in Numbers Protocol Capture (media assets, own chain, paid access only) and in PEAC Protocol (off-chain JWS receipts, pre-1.0). RSL 1.0 has licence tokens but no receipts. Nobody covers free-access and opt-out-state receipts for web pages with a compliance verifier (§3). |
| Is Stellar essential? | **No.** Stellar is a good settlement and anchoring backend. The evidence itself should be chain-agnostic (§5). |
| What can a receipt prove? | That specific terms or a reservation existed and were served to an identified crawler at time T. It cannot prove what the crawler did afterwards (§2.4). |
| Verdict | **No-go** on the original idea (a payment rail plus receipts). **Conditional go** on a narrower gap: *reservation-state receipts* plus an Art 53(1)(c) evidence-pack verifier, run on Testnet, with no USDC received by the builder (§10). |

## 1. The preliminary findings, checked

| Claim | Status | Evidence |
|---|---|---|
| Cloudflare settles pay-per-crawl in stablecoins over x402 | **Confirmed, with an update.** Pay per crawl launched on 1 Jul 2025. It was fiat-billed, with Cloudflare as merchant of record. On 1 Jul 2026 it was succeeded by the Monetization Gateway (x402, USDC / Open USD) and a move to usage-based charging. No paid-crawl counts were ever published. | [pay-per-crawl](https://blog.cloudflare.com/introducing-pay-per-crawl/), [Monetization Gateway](https://blog.cloudflare.com/monetization-gateway/), [x402 blog](https://blog.cloudflare.com/x402/), [ppc.land](https://ppc.land/cloudflare-stops-charging-ai-per-crawl-and-starts-paying-per-answer/) |
| Stellar Foundation's x402 blog cites Cloudflare pay-per-crawl | **Confirmed** (blog of 10 Mar 2026) | [stellar.org](https://stellar.org/blog/foundation-news/x402-on-stellar) |
| Individual developers run x402 pay-per-page sites with public receipts | **Confirmed.** Their "receipts" are on-chain payment tx hashes, not licence records. | [suganthan.com](https://suganthan.com/blog/x402-pay-per-crawl/), [dev.to: 5,811 crawlers came, 5 paid](https://dev.to/bykamo/i-made-my-website-charge-ai-crawlers-with-http-402-in-30-days-5811-came-and-5-paid-2112), [paycrawl (Celo)](https://github.com/Some1Uknow/paycrawl) |
| x402 on Stellar is mature | **Confirmed.** Stellar docs list the OpenZeppelin Relayer plugin (testnet and mainnet) and the free "Built on Stellar" facilitator (sponsored fees, any SEP-41 token, USDC by default). Coinbase's facilitator lists `stellar:testnet` only. Official examples exist in `stellar/x402-stellar`. | [docs](https://developers.stellar.org/docs/build/agentic-payments/x402), [Built on Stellar](https://developers.stellar.org/docs/build/agentic-payments/x402/built-on-stellar), [OZ plugin](https://github.com/OpenZeppelin/relayer-plugin-x402-facilitator), [x402.org supported](https://www.x402.org/facilitator/supported), [examples](https://github.com/stellar/x402-stellar) |
| Crawlers do not arrive with wallets | **Confirmed, and worse than stated** (§4) | |

## 2. Legal basis (primary texts)

### 2.1 DSM Directive (EU) 2019/790, Art 4(3)
> "The exception or limitation provided for in paragraph 1 shall apply on condition that the use of works and other subject matter referred to in that paragraph has not been expressly reserved by their rightholders in an appropriate manner, such as machine-readable means in the case of content made publicly available online."

- Recital 18: for online content, reservation is only appropriate "by the use of machine-readable means, including metadata and terms and conditions of a website or a service".
- Transposition deadline: **7 June 2021** (Art 29). Source: [EUR-Lex 32019L0790](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32019L0790).

Case law that shapes what "machine-readable" means:
- **OLG Hamburg, 5 U 104/24, 10 Dec 2025 (Kneschke v LAION).**
  - A reservation must be machine-*actionable*, judged **against the technology available at the time of use**. Plain-language terms of service did not qualify in 2021.
  - Further appeal to the BGH was allowed. Whether it was filed is **(unverified)**.
  - Sources: [Open Future](https://openfuture.eu/blog/laion-round-2-machine-readable-but-still-not-actionable/), [Bird & Bird](https://www.twobirds.com/en/insights/2025/germany/higher-regional-court-hamburg-confirms-ai-training-was-permitted-(kneschke-v,-d-,-laion)).
- **Rb. Amsterdam, ECLI:NL:RBAMS:2024:6563 (DPG Media v HowardsHome).** Blocking only named bots in robots.txt was not a valid general reservation. [IPKat](https://ipkitten.blogspot.com/2025/02/dutch-court-holds-that-tdm-opt-out-must.html)
- **LG München I, 42 O 14139/24, 11 Nov 2025 (GEMA v OpenAI).** Memorisation and reproduction in outputs fall outside the TDM exception. [Bird & Bird](https://www.twobirds.com/en/insights/2025/landmark-ruling-of-the-munich-regional-court-(gema-v-openai)-on-copyright-and-ai-training)
- **CJEU C-250/25, Like Company v Google.**
  - The hearing was on 10 Mar 2026. The AG opinion was scheduled for 3 Sep 2026; delivery and content are **(unverified)**. No judgment yet.
  - Source: [Bird & Bird](https://www.twobirds.com/en/insights/2026/like-company-v-google-cjeu-holds-first-ever-hearing-on-generative-ai-and-copyright-on-10-march-2026).

**Why this matters for the product.** Because the test looks at the technology available at the time of use, *what signal was served, in which format, and when* is exactly the fact that gets litigated. Today it is typically reconstructed after the fact from the Wayback Machine or server logs.

### 2.2 AI Act, Regulation (EU) 2024/1689, Art 53(1)(c)–(d)
> (c) "put in place a policy to comply with Union law on copyright and related rights, and in particular to identify and comply with, including through state-of-the-art technologies, a reservation of rights expressed pursuant to Article 4(3) of Directive (EU) 2019/790"
> (d) "draw up and make publicly available a sufficiently detailed summary about the content used for training …, according to a template provided by the AI Office"

Recital 106 makes this apply regardless of where training takes place.

Key dates (source: [EUR-Lex OJ:L_202401689](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=OJ:L_202401689)):
- GPAI obligations apply from **2 Aug 2025**.
- Commission fining powers (Art 101) apply from **2 Aug 2026**.
- Models placed on the market before 2 Aug 2025 must comply by **2 Aug 2027** (Art 111(3)).

The **Digital Omnibus on AI** (Reg (EU) 2026/1744, OJ 24 Jul 2026) changes none of these: Art 53(1)(c)/(d), Art 101 timing and Art 111(3) are untouched. It mainly defers the high-risk deadlines. [EUR-Lex OJ:L_202601744](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=OJ:L_202601744)

### 2.3 GPAI Code of Practice, Copyright chapter (published 10 Jul 2025)
Official text: [PDF](https://ec.europa.eu/newsroom/dae/redirection/document/118115).

The measures:
- **M1.1:** keep a written copyright policy.
- **M1.2:** do not circumvent paywalls, and exclude sites recognised as piracy sites.
- **M1.3(1)(a):** follow robots.txt as specified in RFC 9309.
- **M1.3(1)(b):** follow "other appropriate machine-readable protocols" that are either standardised, or state-of-the-art, widely adopted and "generally agreed" through an EU-facilitated process.
- **M1.3(4):** publish crawler information.
- **M1.5:** provide a point of contact and a complaint mechanism for "sufficiently precise and adequately substantiated" complaints.

Signatories and non-signatories ([Commission](https://digital-strategy.ec.europa.eu/en/policies/contents-code-gpai)):
- Signatories include Amazon, Anthropic, Google, IBM, Microsoft, Mistral and OpenAI.
- xAI signed only the safety chapter.
- Meta did not sign.

EU list of recognised opt-out protocols:
- The Commission consulted from 1 Dec 2025 to 23 Jan 2026 and will publish a list of "generally-agreed" opt-out protocols. Candidates: TDMRep, C2PA TDM assertions, AI.txt, Spawning DNT, JPEG Trust, TDM·AI and others. [consultation](https://digital-strategy.ec.europa.eu/en/consultations/commission-launches-consultation-protocols-reserving-rights-text-and-data-mining-under-ai-act-and), [FAQ](https://digital-strategy.ec.europa.eu/en/faqs/stakeholder-consultation-ai-and-copyright-compliance)
- **As of today the list appears unpublished (unverified).** A late-2026 target is reported by secondary sources.

**Product implication.** M1.5 complaints must be "adequately substantiated". A signed, timestamped record of the reservation served to a named crawler is the obvious substantiation artefact for a rightsholder. For the provider, the same record documents compliance under M1.3.

### 2.4 What a licence receipt can and cannot prove

**Can support:**
- Specific terms or a reservation (content hash + signal hash) were served at time T, from origin O, to a request signed by crawler key K (Web Bot Auth).
- A licence (free or paid) was granted under terms X, and a payment reference exists.
- Integrity and timing, admissible as evidence. eIDAS Art 41(1) says electronic time stamps may not be denied effect solely for being electronic or non-qualified. eIDAS 2 Art 45k does the same for electronic ledgers. [eIDAS](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32014R0910), [eIDAS 2](https://eur-lex.europa.eu/legal-content/EN/TXT/HTML/?uri=CELEX:32024R1183)
- The limit of that admissibility: only *qualified* timestamps and ledgers carry a **presumption** of accuracy and integrity. A Stellar anchor is admissible, but its weight is left to the judge's free assessment. A qualified RFC 3161 timestamp from an EU QTSP is strictly stronger evidence.

**Cannot prove:**
- That training did or did not happen, or what was copied, retained or memorised.
- That the reservation was legally "appropriate" or "machine-actionable". That is a question about the protocol, decided by courts case by case.
- That the provider has an Art 53(1)(c) policy. A receipt is at most an input to that policy.
- Any official status. No court or the Commission recognises receipts, and they are not a protocol "generally agreed" under M1.3(1)(b).
- Anything about crawlers that did not identify themselves. An unsigned stealth crawler cannot be tied to a receipt.

**Wording rule for all marketing:** say "tamper-evident record of the terms served", never "proof of compliance" or "AI Act compliant".

## 3. Does anyone already offer the evidence layer?

| Player | Terms | Receipt | Chain | Free access covered | Compliance verifier |
|---|---|---|---|---|---|
| **Numbers Protocol Capture x402 Licensing** | tdm-policy, C2PA | "audit-ready receipt linking agent → asset → payment → licence terms" (marketing, **unverified** schema) | Numbers Mainnet (own chain) + USDC on Base | No (paid only) | Frames Art 50 (transparency), not 53(1)(c) |
| **PEAC Protocol** (Apache-2.0, pre-1.0) | `/.well-known/peac.txt` | Ed25519 JWS receipts, audit bundles, offline verifier | Optional, external | Partly | Generic, no EU framing |
| **RSL 1.0 / OLP** | RSL XML (the leading terms standard, 1,500+ organisations, backed by Cloudflare, Fastly and Akamai) | Opaque OAuth licence token. No receipts or audit log (out of scope) | None | n/a | None |
| Cloudflare (Monetization Gateway, Content Signals) | Content-Signal in robots.txt | `crawler-charged` header / x402 settlement header only | Stablecoin settlement | No | Cloudflare-held logs |
| TollBit, Microsoft PCM | Proprietary | Platform-held audit logs | None | No | Platform-internal |
| Liccium TDM·AI | ISCC-bound opt-out declarations with verifiable credentials | Declaration side only, no access receipts | None | n/a | Registry lookup |
| Story Protocol / DATA Foundation "Trace" | On-chain licence schemas | Usage attestations for *submitted datasets* | Story L1 | n/a | Dataset audit, not web crawl |
| Peek-Then-Pay, Skyfire KYAPay | JWT licences / payment tokens | Signed licences, no public log | None | No | None |

Sources: [Capture](https://captureapp.xyz/products/x402-licensing/), [PEAC](https://github.com/peacprotocol/peac), [RSL spec](https://rslstandard.org/rsl), [OLP](https://rslstandard.org/api), [Content Signals](https://contentsignals.org/), [TollBit](https://tollbit.com/bot-paywall/), [MS PCM](https://searchengineland.com/microsoft-launches-publisher-content-marketplace-for-ai-licensing-468191), [Liccium](https://github.com/liccium/tdmai), [Story/Trace](https://cryptodaily.co.uk/2026/06/story-protocol-ai-copyright-pivot-training-data-audit-trail), [Peek-then-pay](https://peekthenpay.org/).

Research is converging on the same design:
- [Aegon, arXiv 2604.06693](https://arxiv.org/html/2604.06693): JWT licences plus a CT-style Merkle ledger. Design only. It states that "no existing system provides audit infrastructure".
- [terms.txt, arXiv 2609.11152](https://arxiv.org/abs/2609.11152), 10 Sep 2026.
- [Agent-access receipts, Frontiers, 10 Sep 2026](https://www.frontiersin.org/journals/computer-science/articles/10.3389/fcomp.2026.1900546/full).

**Expect entrants within months.**

**Plain answer.** Paid-access receipts are **taken** (Capture for media assets; PEAC generically). What remains open:
1. Receipts that bind the **reservation/licence state in force at the moment of access** (RSL + TDMRep + robots.txt/Content-Signal + AIPREF, hashed together) to the content hash and a Web Bot Auth crawler identity.
2. Receipts for **free and refused access**. No product records "no reservation at T" or "reservation served, access refused at T". These are the records that matter most under Art 4(3).
3. A **verifier that outputs an evidence pack** for an Art 53(1)(c) policy file or a Code M1.5 complaint.
4. **Neutral public anchoring** for web-crawl evidence (Capture anchors on its own chain, for media only).

## 4. Demand: who installs, who uses, who pays

Evidence that the problem is real:
- AI crawling was 52% of requests in June 2026, per a TechCrunch summary **(unverified)**.
- TollBit: 30% of AI scrapes in Q4 2025 ignored permissions. [Media Copilot](https://mediacopilot.ai/ai-scrapers-bypassing-publisher-protections/)
- Perplexity stealth crawling. [Cloudflare](https://blog.cloudflare.com/perplexity-is-using-stealth-undeclared-crawlers-to-evade-website-no-crawl-directives/)
- Crawl-to-referral ratios in the hundreds to tens of thousands to one. [Cloudflare Radar](https://blog.cloudflare.com/ai-search-crawl-refer-ratio-on-radar/)

Evidence that per-crawl payment is not happening:
- Cloudflare replaced pay-per-crawl after one year and published no transaction counts. [ppc.land](https://ppc.land/cloudflare-stops-charging-ai-per-crawl-and-starts-paying-per-answer/)
- Artemis/Visa: about 89% of x402 dollar volume is wash, test or internal traffic, leaving about $15M real in total. Chainalysis ties the Q4 2025 spike to a memecoin. [Bitget](https://www.bitget.com/news/detail/12560605260655), [Chainalysis](https://www.chainalysis.com/blog/x402-agentic-payments-adoption/)
- Money flows through bilateral deals with large publishers, not small sites: Amazon–NYT $20–25M/yr; OpenAI News Corp >$250M over 5 years; Microsoft PCM. [Engadget](https://www.engadget.com/ai/the-new-york-times-and-amazons-ai-licensing-deal-is-reportedly-worth-up-to-25-million-per-year-135523853.html), [SEL](https://searchengineland.com/microsoft-launches-publisher-content-marketplace-for-ai-licensing-468191)
- Bartz v Anthropic ($1.5B, final approval 20 Jul 2026) came from pirated acquisition, not crawling. It raises the value of documented lawful provenance but creates no per-crawl payment duty. [Authors Guild](https://authorsguild.org/news/court-grants-final-approval-anthropic-copyright-settlement/)

A tailwind: identity is now available. Web Bot Auth (RFC 9421 signatures) became an IETF WG document on 1 Sep 2026. OpenAI, Anthropic, Perplexity and Common Crawl sign requests. [Cloudflare](https://blog.cloudflare.com/signed-agents/), [draft](https://datatracker.ietf.org/doc/html/draft-meunier-web-bot-auth-architecture). This means receipts can name the crawler without the crawler's cooperation beyond signing, which it already does.

**Realistic first 30 days** (a judgement, not sourced data):
- **Installers:**
  - Stellar ecosystem developers and indie/technical bloggers, reachable through the Stellar Türkiye chapter, SCF Discord and the x402 community.
  - Maybe one or two small EU publishers or rights-management people who follow the TDM debate.
  - A plausible target is 5–15 independent domains.
- **Users of receipts:** signing crawlers that already visit (GPTBot, ClaudeBot, CCBot and others). They generate receipts **passively**. This is the key design point: *crawlers do not need to cooperate for free- and refused-access receipts to exist*.
- **Users of the verifier:** rightsholders drafting M1.5 complaints, and researchers. Compliance teams at GPAI providers will not buy within 30 days. There is no public procurement evidence.
- **Payers:** realistically **zero** in 30 days. Any SCF Instaward is the only funding.

## 5. Stellar ecosystem and whether Stellar is essential

**No SCF-funded project, hackathon project or repo** does crawler payments, content licensing or licence receipts on Stellar. Searches through `gh search repos`, SCF and DoraHacks found none. The nearest:
- Stellar agent paywalls: [Query402](https://github.com/Query402/Query402), [Lumora](https://github.com/privexlabs/lumora), [agentpaywall](https://github.com/starship-88/agentpaywall), [ApiCharge (SCF #40, $79K)](https://communityfund.stellar.org/project/apicharge-djv).
- Stellar Hacks: Agents (260+ projects). Winners include RenderGate **(unverified)**.
- Stellar Attestation Service (EAS-style, [soroban-sas](https://github.com/Soroban-Eas/soroban-sas)), which is not about licensing.
- Pay-per-crawl exists on other chains ([paycrawl on Celo](https://github.com/Some1Uknow/paycrawl), Base).

**Is Stellar essential? No.**
- Signed JWS/COSE receipts plus a Merkle transparency log (RFC 9162 style) and a qualified RFC 3161 timestamp give stronger legal weight without any chain (§2.4).
- Stellar adds three things:
  - Cheap, neutral, public anchoring: one `MEMO_HASH` transaction per batch at the 100-stroop base fee. [fees](https://developers.stellar.org/docs/learn/fundamentals/fees-resource-limits-metering)
  - About 5 s finality.
  - A production x402/MPP settlement path (`@x402/stellar`, `@stellar/mpp`) for the optional paid tier.
- The honest framing for an SCF application: **a chain-agnostic receipt format, with Stellar as the reference anchoring and settlement backend.**

SCF facts:
- Build Award is up to $150K.
- Instawards (up to $15K, recommended by an ambassador chapter) replaced Kickstart.
- SCF #46 closes **8 Nov 2026**.
- Türkiye is eligible: XBank received $110K and there is an active Stellar Türkiye chapter.
- Sources: [SCF v7](https://stellar.org/blog/ecosystem/introducing-scf-v7), [rules](https://stellar.gitbook.io/scf-handbook/scf-awards/official-rules-for-submissions), [XBank](https://www.risein.com/blog/xbank-from-turkey-received-funding-from-stellar-community-fund).

## 6. 30-day MVP

**Scope:** reservation-state receipts plus a verifier. Payment is an optional Testnet demo only.

**Deliverables:**
1. **Receipt spec v0.1** (JSON + JWS/Ed25519). Fields:
   - origin, URL, content SHA-256, timestamp;
   - hashes and raw copies of robots.txt, the Content-Signal line, the TDMRep `tdm-reservation`/`tdm-policy` and the RSL licence document in force;
   - crawler identity (Web Bot Auth key thumbprint + verification result, or `unverified` + UA/IP class);
   - decision (`served-free-licence` / `served-paid` / `refused-reserved`);
   - optional x402 payment reference.
   - Align with RSL for terms and reuse PEAC's receipt envelope if its licence permits, rather than inventing a competing format.
2. **Edge middleware:** a Cloudflare Worker, plus an Express/Node middleware, that verifies Web Bot Auth, issues receipts and appends them to a Merkle log.
3. **Anchoring:** hourly Merkle root → Stellar **Testnet** `MEMO_HASH` tx. Optionally also an RFC 3161 timestamp from a free TSA, as a comparison.
4. **Verifier** (static web page + CLI). Given a receipt or a batch, it:
   - checks signatures, Merkle inclusion and the anchor tx;
   - renders an "evidence pack" (PDF/HTML) with a fixed disclaimer from §2.4 and a template for a Code M1.5 complaint.
5. **Optional paid tier demo:** x402 on Stellar **Testnet** through the Built on Stellar facilitator, showing a `served-paid` receipt.
6. Public dashboard of anonymised receipt counts per crawler.

The existing ActEvidence engine (worker, sandboxed browser, SSRF egress proxy, per the P3 commit) is a candidate for capturing third-party reservation state for the verifier.

**Testnet vs mainnet:**
- **Testnet only** for everything involving USDC during the 30 days. This keeps the builder out of the Türkiye payment ban (§7.3).
- Mainnet anchoring of Merkle roots (the builder pays the XLM fee and receives nothing) is technically trivial. Hold it until a Turkish lawyer confirms that paying network fees is outside the 2021 regulation.
- In any deployment, x402 payments go to the **publisher's** own address, never to the builder.

**Acceptance tests:**
- A GPTBot/ClaudeBot-style signed request against a page with `tdm-reservation: 1` yields a `refused-reserved` receipt. Its hashes match the exact robots.txt/TDMRep/RSL bytes served.
- An unsigned request yields a receipt marked `identity: unverified`. The verifier shows that it cannot be attributed.
- Tampering with any byte of a receipt, or omitting one from a batch, fails verification: signature, inclusion proof and anchor mismatch.
- The verifier, run fully offline on a receipt plus proof plus Testnet tx id, reproduces the result.
- Changing the reservation between two fetches produces two receipts with different signal hashes. The evidence pack shows the timeline.
- The x402 Testnet flow issues exactly one `served-paid` receipt per settled payment, and a replayed payment is rejected.
- The evidence pack contains no wording from the banned-claims list ("proof of compliance", "AI Act compliant").

**What counts as independent usage** (count only these):
- Domains not owned or controlled by the builder, and not by a friend asked to help. Each is verified through a DNS TXT record and must be live for 7+ days.
- Receipts issued to crawlers with **verified Web Bot Auth keys from third-party operators**. Traffic from the builder's own test crawlers is excluded.
- Verifier runs from IPs or accounts other than the builder's.
- Targets (a judgement): at least 5 independent domains, 1,000+ third-party receipts, 3 external verifier runs, and 1 written feedback from a rightsholder or legal practitioner.

## 7. Risks

### 7.1 Crawlers that never pay
This is the base case (§4). Mitigation: the product's core value must not depend on payment. Free and refused receipts are issued passively for any crawler that signs requests. Unsigned or stealth crawlers get `unverified` receipts that attribute nothing.

### 7.2 Legal overclaiming
The largest reputational risk. Keep to the §2.4 wording rule. Other points:
- Do not call receipts compliant with a "generally agreed protocol" until the Commission list is out.
- Put a disclaimer on every evidence pack.
- Get one EU copyright practitioner to review the claims before public launch.

### 7.3 Türkiye crypto-payment rules (builder resident in Türkiye)

**The payment ban**
- TCMB, *Ödemelerde Kripto Varlıkların Kullanılmamasına Dair Yönetmelik* (RG 16.04.2021 No. 31456): crypto may not be used "directly or indirectly" in payments. [TCMB PDF](https://www.tcmb.gov.tr/wps/wcm/connect/6937855a-7c29-4d08-a26e-51ef3273c022/%C3%96demelerde+Kripto+Varl%C4%B1klar%C4%B1n+Kullan%C4%B1lmamas%C4%B1na+Dair+Y%C3%B6netmelik.pdf?MOD=AJPERES), [Moroğlu Arseven](https://www.morogluarseven.com/insights/publications/articles-en/central-bank-of-turkey-prohibits-the-use-of-crypto-assets-in-payments/)
- Practitioners read it as covering individuals accepting crypto for services, including software. There is no export carve-out.
- Sanctions for individuals are unclear, and whether they have ever been applied is **(unverified)**.
- **Treat receiving USDC for the product or for licensed access as prohibited until a Turkish lawyer says otherwise.**

**Licensing**
- Law No. 7518 (RG 02.07.2024) puts crypto asset service providers under SPK licensing. Merely receiving crypto is not a KVHS activity. Custodying or transferring crypto *for others* could be one, which is another reason for publishers' funds to go directly to the publishers. [CMS](https://cms.law/en/tur/legal-updates/tuerkiye-introduces-new-crypto-asset-regulations-a-landmark-development-in-digital-finance)

**Cash-out limits**
- MASAK General Communiqué No. 29 (RG 28.06.2025) caps stablecoin withdrawals from Turkish platforms at $3,000/day and $50,000/month, with waiting periods. [AA](https://www.aa.com.tr/tr/ekonomi/kripto-varliklarin-transfer-islemleriyle-ilgili-limit-ve-zaman-siniri-duzenlemesi-yapildi/3615874)

**Tax**
- The crypto transaction tax bill was withdrawn on 27 Mar 2026. [BloombergHT](https://www.bloomberght.com/kripto-varliklara-vergi-teklifi-geri-cekildi-3773037)
- Service income is taxable in TRY whatever the currency it is paid in.

**Also check with the lawyer**
- Whether an SCF award paid in XLM is a "payment" under the 2021 regulation. A grant is arguably not payment for goods or services, but it is **(unverified)**.

**Design consequences**
- Build the product as software that publishers self-host, so that payments settle to the publishers.
- Monetise the builder's side (a hosted verifier or evidence packs) through fiat invoicing, or through a non-Turkish entity if stablecoins are ever needed.

### 7.4 Other risks
- **Fast followers.** Cloudflare, RSL/Fastly, PEAC or Capture could add free-access receipts quickly. The defensible part is the open spec, the verifier and the evidence-pack wording, not the middleware.
- **Standards drift.** The Commission list or AIPREF may bless a different signal. The receipt hashes *all* signals, so it survives this.
- **Privacy.** Receipts contain crawler IPs. Store key thumbprints and IP classes, not raw IPs, and document a GDPR basis.

## 8. Differentiation in one line

> Cloudflare, TollBit and Capture record **who paid**; this records **what the rightsholder said, to whom, and when**, including when nobody paid, in a form a third party can verify without trusting the host.

## 9. Product names

Domain and GitHub/npm status as of 2026-09-25, checked through RDAP (.com/.io/.dev/.xyz). **No USPTO/EUIPO trademark search was done.** Run one before committing to a name.

| # | Name | Domains (.com/.io/.dev/.xyz) | GitHub / npm | Conflicts found |
|---|---|---|---|---|
| 1 | **CrawlReceipt** | all free | free / free | None. Apify has a loosely similar "Source Receipt Extractor". Most descriptive option. |
| 2 | **ActEvidence** (current repo name) | all free | free / free | None. Descriptive phrase, so weaker trademark. Leans on the AI Act rather than TDM. |
| 3 | **Tallyrights** | all free | free / free | Generic "Tally" brands (TallyPrime, Tally.so). Check classes 9/42/45. |
| 4 | **CrawlClerk** | all free | free / free | None found. Somewhat generic. |
| 5 | **ProofOfCrawl** | all free | free / free | Could be confused with crawlproof.com (a live AI-crawler tool). "Proof-of-" reads as a crypto token. Its "proof" framing also risks overclaiming (§7.2). |

Avoid:
- **Instaward:** instaward.com belongs to Instaward AB (Sweden), the GitHub org is taken, and the name collides with the SCF award name.
- **Consentry:** a live "consent layer for AI" product.
- **CrawlProof:** a live product.
- **Licentia:** crowded.
- **Rightsmark:** close to an IP law firm.

**Recommendation:** CrawlReceipt for the product and spec, with ActEvidence kept as the company/engine name.

## 10. Verdict

**No-go** on the idea as first framed (x402 pay-per-crawl on Stellar with receipts):
- Payment is commoditised (Cloudflare, Stellar's own x402 stack, individual developers).
- Crawler payment volume is close to zero.
- Paid-access receipts already exist (Capture, PEAC).
- Receiving USDC is legally risky for a Türkiye-resident builder.

**Conditional go** on the closest genuinely open gap: **reservation-state receipts for free and refused access, bound to Web Bot Auth crawler identity, anchored publicly, plus a verifier that outputs an Art 53(1)(c) / Code M1.5 evidence pack.** Why:
- It needs no crawler cooperation beyond the request signing that major AI crawlers already do.
- It answers the exact fact courts now test: the machine-readable signal and the technology at the time of use (OLG Hamburg).
- It serves the Code's "adequately substantiated" complaint requirement.
- It has no Stellar-native competitor, and no competitor anywhere covers free access.

Conditions for the go:
1. Testnet only for any USDC flow until a Turkish lawyer's written opinion is in hand.
2. The receipt format is open and chain-agnostic, and aligned with RSL/TDMRep/PEAC. Stellar is the reference anchor, not a hard dependency.
3. Marketing follows the §2.4 claims rule, reviewed by an EU copyright practitioner.
4. Kill criterion: fewer than 3 independent domains after 30 days. At that point, fold the work into a contribution to PEAC or RSL rather than a standalone product.

**Timing:** SCF #46 closes 8 Nov 2026. The 30-day MVP fits before it. An Instaward through the Stellar Türkiye chapter is the lighter-weight route.
