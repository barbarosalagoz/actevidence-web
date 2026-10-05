# Privacy notice: draft for the lead-forms phase (English)

**Status: draft for legal review. Not published.** Dated 2 October 2026.

This is the privacy notice the website will need once the contact form and the website-scan request are
switched on (`PUBLIC_ENV__CONTACT_FORM=1`; `docs/DEPLOY.md` step 6). Until then the live site keeps the
short notice at `/privacy/` (`web/pages/privacy/+Page.tsx`), which describes the static site.

It was drafted on the `site-trust` branch (PR #10) and carried over here as a document so that it can be
reviewed without blocking deployments. Changes from the branch version:

- The AI assistant purpose and the Anthropic processor entry are left out. The assistant is a separate
  decision (PR #17); if it ships, its section comes back.
- Email runs on Google Workspace, not mailbox.org (since 30 September 2026). Google is listed as a
  processor and under international transfers, because Google may process email outside the EEA.
- Every open decision is a `[TO COMPLETE · owner]` or `[TO COMPLETE · counsel]` marker, exactly as it would
  render on the page. The markers are listed at the end with a note in Turkish for the lawyer.

Nothing in this draft claims legal approval. It contains no legal conclusions.

---

## Privacy notice

*Draft last edited 2 October 2026.*

### Who is responsible

The controller of personal data processed through this website is Blockforge Akademi Eğitim Ltd. Şti.,
Kızılırmak Mah. 1443 Cad. No: 25B İç Kapı No: 8, Çankaya, Ankara, Türkiye. ActEvidence is a trading name
of this company. Contact for all privacy questions: barbaros@actevidence.tech.

### Representative in the European Union

The controller is established outside the European Union. Under Article 27 of the General Data Protection
Regulation (GDPR), a controller outside the EU that offers services to people in the EU may need to appoint
a representative in the EU. Whether this applies, and who the representative is, must be decided by
counsel.

> **[TO COMPLETE · counsel]** EU representative under GDPR Article 27: whether one is required, and if so
> its name, address and contact details (marker 1)

### What we process and why

We do not use analytics or advertising tools, and we do not sell personal data or share it for marketing.
Our database and application server are hosted in the European Union. Every automatic deletion described
below is recorded in an audit log that contains identifiers only, no personal data.

#### Review and workshop requests

When you send a request through the contact form, we use your details to reply and to discuss a possible
review or workshop.

| | |
|---|---|
| **Data** | Name, work email, company, company website, the AI product or system, where users encounter it, target markets, your message, and the time and version of your consent confirmation. A keyed hash of your IP address (never the address itself) for rate limiting. You don't have to use the form; if you do, we need your name, email, company and message to reply. |
| **Lawful basis** | **[TO COMPLETE · counsel]** Lawful basis for review and workshop requests (GDPR Article 6(1)) (marker 2) |
| **How long we keep it** | 12 months after your last contact with us if no engagement follows. If you become a client, for the contract term plus 12 months. |
| **Who receives it** | ActEvidence staff. Hetzner (hosting). Cloudflare (website delivery and spam protection). Our server sends us a notification that a request arrived; it is delivered through Google Workspace and contains a reference number only, none of your details. If we reply to you by email, the reply goes through Google Workspace. |

#### Website scan requests

When you ask us to scan a website for AI transparency signals, we use the request to approve, run and
report on the scan.

| | |
|---|---|
| **Data** | The website address to scan, your contact email, the time of your consent, a keyed hash of your IP address, and a hash of the status link we give you (never the link itself). |
| **Lawful basis** | **[TO COMPLETE · counsel]** Lawful basis for website scan requests (GDPR Article 6(1)) (marker 3) |
| **How long we keep it** | 6 months after the request is closed or, if it is never closed, 6 months after it was created, if no engagement follows. If it is part of an engagement, for the contract term plus 12 months. |
| **Who receives it** | ActEvidence staff. Hetzner (hosting). Our server sends us a notification through Google Workspace with a reference number only. |

#### Findings and reports

A scan produces findings about the scanned website. A person reviews every finding before anything is
released, and a report is released to the client only after a person approves it.

| | |
|---|---|
| **Data** | Findings about the scanned website, and cropped screenshots of its chat or AI features. Before a screenshot is saved, every image in it is blacked out and staff names shown in a chat greeting are masked, so that it contains no personal data of the website's staff. Reviewer names and notes. |
| **Lawful basis** | **[TO COMPLETE · counsel]** Lawful basis for findings, evidence and reports (GDPR Article 6(1)) (marker 4) |
| **How long we keep it** | Deleted together with the scan request they belong to: 6 months after closure (or after creation, if the request is never closed), or the contract term plus 12 months for clients. |
| **Who receives it** | ActEvidence staff. Hetzner (hosting). The client who requested the review. |

#### Security and operation of the website

To deliver the website, keep it available and protect it from abuse.

| | |
|---|---|
| **Data** | Technical request data such as time, requested route, response status and a request identifier. Rate-limit counters keyed by a keyed hash of your IP address. Cloudflare processes IP addresses and browser signals to deliver the website and to run its spam protection (Turnstile) on the contact form. |
| **Lawful basis** | **[TO COMPLETE · counsel]** Lawful basis for security and operations logging (GDPR Article 6(1)) (marker 5) |
| **How long we keep it** | Server logs: 30 days. Rate-limit counters: 1 day. The audit log, which holds identifiers only, is kept for 24 months. **[TO COMPLETE · owner]** Cloudflare's retention of request logs for this website (marker 6) |
| **Who receives it** | Hetzner (hosting). Cloudflare (website delivery, spam protection and the secure tunnel to our server). |

#### Backups

Our database is backed up daily. Backups are encrypted before they leave our server and are stored with
Cloudflare R2 in its EU jurisdiction. We keep four weekly backup cycles, so a deleted record is gone from
every backup within about five weeks.

### Service providers and where your data goes

These providers process data on our behalf, under a data processing agreement.

| Provider | What it does for us |
|---|---|
| **Hetzner** | Hosting of our application server and database, in a data centre in the European Union. **[TO COMPLETE · owner]** Hetzner data centre location chosen for the server (marker 7) |
| **Cloudflare** | Website delivery (content delivery network), spam protection (Turnstile), the secure tunnel from the internet to our server, and encrypted backup storage (R2, EU jurisdiction). Cloudflare runs a global network, so data can be processed outside the EU. |
| **Google (Google Workspace)** | Our email: the barbaros@actevidence.tech mailbox, our replies to you, and the notifications our server sends us when a request arrives. Google may store and process email outside the EU. **[TO COMPLETE · owner]** Google's contracting entity for our Google Workspace account and its address, from the Google Workspace data processing terms (marker 8) |
| **Tailscale** | Private network that lets our staff reach the server. It handles the staff devices' network details, not visitor or client data. |
| **Healthchecks.io** | Monitoring that alerts us when the server or backups stop working. It receives no personal data. |
| **GitHub** | Hosts our source code and software images. It receives no visitor or client data. |

> **[TO COMPLETE · owner]** Legal name and address of each provider above, taken from its data processing
> agreement (marker 9)

### International transfers

Some providers above process data outside the European Economic Area: Cloudflare, Google, Tailscale and
GitHub. Our staff may also access data hosted in the EU remotely from Türkiye, which is a third country
under the GDPR. The safeguards for each transfer must be decided by counsel.

> **[TO COMPLETE · counsel]** Transfer mechanism for remote access from Türkiye to EU-hosted data (for
> example an adequacy decision, standard contractual clauses or another Article 46 safeguard) (marker 10)

> **[TO COMPLETE · counsel]** Transfer mechanism for each provider that processes data outside the EEA
> (Cloudflare, Google, Tailscale, GitHub) (marker 11)

### Turkish data protection law

> **[TO COMPLETE · counsel]** Whether and how Turkish Law No. 6698 on the Protection of Personal Data
> (KVKK) applies and must appear in this notice (marker 12)

### Automated decisions

We make no decisions about you by automated means. Scan findings are reviewed by a person before they are
used.

### Your rights

Under the GDPR you have the right to:

- access the personal data we hold about you and receive a copy;
- have inaccurate data corrected;
- have your data deleted;
- restrict how we use your data;
- receive data you gave us in a portable format;
- object to processing based on legitimate interests;
- withdraw consent at any time, where processing is based on consent, without affecting earlier processing.

To exercise any of these rights, write to barbaros@actevidence.tech. We may ask you to confirm your identity.
We reply within one month.

You also have the right to lodge a complaint with a data protection supervisory authority, in particular in
the EU country where you live, where you work or where you believe the infringement took place.

> **[TO COMPLETE · counsel]** Competent or lead supervisory authority for the controller, if any, and its
> contact details (marker 13)

### Cookies

This website sets no analytics or advertising cookies. What is stored in your browser is listed on the
cookies page (`/cookies/`), which must be updated for the spam check (Cloudflare Turnstile) before the form
goes live.

### Changes

We will update this notice when our processing changes and show the date of the latest version on this
page.

---

## Open markers: list for the lawyer

13 markers. "counsel" needs a legal decision; "owner" is a fact the site owner must supply. The note after
each marker is in Turkish, for forwarding.

| # | Owner | Marker | Not (TR) |
|---|---|---|---|
| 1 | counsel | EU representative under GDPR Article 27 | AB dışında yerleşik veri sorumlusu olarak GDPR m. 27 uyarınca AB'de temsilci atamamız gerekiyor mu? Gerekiyorsa temsilcinin adı, adresi ve iletişim bilgileri bildirime yazılacak. |
| 2 | counsel | Lawful basis: review and workshop requests | İletişim formuyla gelen inceleme ve atölye taleplerinin işlenmesi için GDPR m. 6(1) kapsamındaki hukuki dayanak (sözleşme öncesi adımlar mı, meşru menfaat mi, açık rıza mı?). |
| 3 | counsel | Lawful basis: website scan requests | Web sitesi tarama taleplerinin işlenmesi için GDPR m. 6(1) hukuki dayanağı. |
| 4 | counsel | Lawful basis: findings, evidence and reports | Tarama bulguları, kırpılmış ekran görüntüleri ve raporlar için GDPR m. 6(1) hukuki dayanağı. Ekran görüntülerinde kişisel veri kalmaması için görseller karartılıyor, personel adları maskeleniyor. |
| 5 | counsel | Lawful basis: security and operations logging | Sunucu kayıtları, hız sınırlama sayaçları ve Cloudflare'in güvenlik işlemleri için GDPR m. 6(1) hukuki dayanağı. |
| 6 | owner | Cloudflare's retention of request logs | Cloudflare'in bu site için istek kayıtlarını ne kadar süre tuttuğu. Sahip, Cloudflare hesap ayarlarından ve sözleşmesinden teyit edecek; hukuki karar gerekmiyor. |
| 7 | owner | Hetzner data centre location | Sunucu için seçilen Hetzner veri merkezinin yeri (ülke ve şehir). Sahip bildirecek. |
| 8 | owner | Google's contracting entity for Google Workspace | Google Workspace hesabımızın sözleşme tarafı olan Google tüzel kişiliği (ör. Google Ireland Limited mi, Google LLC mi) ve adresi; Google Workspace veri işleme şartlarından alınacak. Bildirimde nasıl anılacağı sorusu LEGAL_REVIEW.md'deki 1 numaralı açık soruyla aynı. |
| 9 | owner | Legal name and address of each provider | Listedeki her sağlayıcının (Hetzner, Cloudflare, Google, Tailscale, Healthchecks.io, GitHub) veri işleme sözleşmesindeki tüzel kişi adı ve adresi. Sahip toplayacak. |
| 10 | counsel | Transfer mechanism: remote access from Türkiye | AB'de barındırılan verilere Türkiye'den uzaktan erişim bir üçüncü ülkeye aktarım sayılıyor. Hangi aktarım mekanizması uygulanacak: yeterlilik kararı yok; standart sözleşme hükümleri mi, GDPR m. 46 kapsamında başka bir güvence mi? |
| 11 | counsel | Transfer mechanism: providers outside the EEA | AEA dışında veri işleyen sağlayıcılar (Cloudflare, Google, Tailscale, GitHub) için aktarım mekanizması: AB-ABD Veri Gizliliği Çerçevesi sertifikası mı, standart sözleşme hükümleri mi? Her sağlayıcı için ayrı ayrı belirtilecek. |
| 12 | counsel | KVKK: whether and how it applies | 6698 sayılı KVKK bu bildirime uygulanıyor mu, uygulanıyorsa bildirimde nasıl yer alacak (ayrı bir aydınlatma metni mi, aynı metin içinde bir bölüm mü, VERBİS kaydı gerekiyor mu)? |
| 13 | counsel | Competent or lead supervisory authority | Veri sorumlusu AB dışında olduğundan GDPR anlamında bir lider denetim makamı var mı? Varsa hangisi ve iletişim bilgileri; yoksa bildirimde şikâyet hakkının nasıl ifade edileceği. |
