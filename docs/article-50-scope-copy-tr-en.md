# Article 50 review: scope wording (EN and TR)

Drafted 2026-10-05 from `docs/actevidence-capability-audit-2026-10-05.md` (commit `a89a8ce`), revised the
same day to match the content PR. Control ids refer to `docs/article-50-control-matrix.csv`. Legal
references are **drafts for review by qualified legal counsel**, not legal conclusions. The wording follows
the site's content rules (`web/scripts/content-rules.mjs`): no certification, guarantee or completeness
claims; Turkish role terms carry the English term in brackets at first use on a page.

## What backs each sentence

Three kinds of statement are kept apart below, and the label at the start of each block says which applies:

- **Implemented software, tested.** Code in this repository with tests that were executed on 2026-10-05
  (engine, API, report, end-to-end). These sentences are backed by code and test results.
- **Documented manual procedure.** A written, versioned procedure, form or report template in this
  repository that a person follows. **None exists on commit `a89a8ce`.** The repository holds no
  questionnaire, declaration form, role-assumption record, review checklist or report template beyond the
  pipeline's PDF. Statements about questionnaires, declarations, role records, Article 50(3) or 50(4)
  reviews are therefore not made as current services.
- **Planned.** Confirmed roadmap items (`docs/DEMO.md`, `engine/tests/fixtures/demo/README.md`: reading
  an AI-generated mark in image metadata) and audit recommendations (Turkish phrases, mobile viewport),
  distinguished as such.

What the human reviewer does is the one manual step the software records: approve, reject or send back a
finding (`finding.reviewed` audit row), approve a report against its hash and release it. That step is
implemented and tested (GOV-02, GOV-03); the reviewer's identity is recorded as `staff`, not by name, and
no separate clarity, accessibility or role judgement is recorded anywhere.

---

## English

### What the review checks today

**Implemented software, tested** (TRN-01, TRN-01c, TRN-01d, EVD-01, PRV-01):

- First-message AI disclosure in a website chat assistant. The tool loads one public page once in an
  isolated desktop browser, opens a chat widget it recognises by the widget's own launcher, and records
  whether the first visible message, the widget header or the launcher says the visitor is talking to an
  AI, using phrase lists in English, Dutch, French, Swedish and German. Article 50(1) read with Article
  50(5), the timing element: draft mapping.
- Evidence you can check: a screenshot cropped to the widget with every image blacked out, the texts as
  shown, the page address, and a SHA-256 hash of each item.
- Names: a name the tool's rules detect in the first message, header or launcher is replaced with [name]
  in the stored text and blacked out in the screenshot. A greeting that looks personal but has no name the
  rules can isolate is kept as seen and flagged for the reviewer, who decides before anything is released.

**Implemented software, tested: human review before release** (GOV-01, GOV-02, GOV-03):

- A member of our team reads the evidence and approves, rejects or sends back each observation. Nothing is
  released without an approval, and the released content is locked by its hash. The report is rendered in
  English and Turkish with the hash on every page.
- The reviewer is a member of the ActEvidence team; who that is, and their background, is on the About
  page. The review does not record a separate clarity or accessibility judgement.

### Not covered today

- Mobile web viewports and native applications (TRN-01g, TRN-01h). A desktop browser result is not a mobile
  or app result.
- Pages beyond the one reviewed, logged-in areas, multi-step journeys, voice agents and telephone lines
  (TRN-01i).
- Chat widgets that load late, on scroll or after cookie consent, and widgets from vendors the tool does not
  recognise (TRN-01a, TRN-01j, TRN-01k). When the tool sees no widget, the report says none was seen in that
  load, not that there is no assistant.
- Disclosures in Turkish or in other languages outside the five above (TRN-01d).
- What the assistant says after a visitor writes to it. The tool never types into a chat (SAF-01).
- Provider or deployer roles, customer declarations and documentation (ROLE-01, DOC-01). The report records
  none of these. No documented manual procedure exists for them.
- Emotion recognition and biometric categorisation, Article 50(3) (TRN-03).
- Deepfake disclosure under Article 50(4), and the separate disclosure under the same paragraph of
  AI-generated or manipulated text published to inform the public on matters of public interest, whose
  exception covers text that has undergone human review or editorial control where a natural or legal
  person holds editorial responsibility for its publication (TRN-04).
- Machine-readable marking of AI-generated audio, image, video or text, Article 50(2) (TRN-02).

### Planned and recommended, not available today

- **On the roadmap:** reading an AI-generated mark in image metadata. That would show that a mark is
  present in a file; it would not cover audio, video or text, or the robustness and interoperability that
  Article 50(2) describes.
- **Recommended by the audit, not yet scheduled:** Turkish disclosure wording and a mobile web viewport in
  the automated check. (A code change for Turkish wording is proposed in the engine fix PR; until it is
  released, the live service does not have it.)

### Scope-limits block (home page and the pricing entry)

> The review does not provide AI Act risk classification, data-governance audits, legal opinions or a
> compliance certificate. Legal conclusions require qualified legal counsel; broader assessments require
> appropriately qualified specialists.

---

## Türkçe

### İnceleme bugün neleri kontrol ediyor

**Uygulanmış yazılım, test edilmiş** (TRN-01, TRN-01c, TRN-01d, EVD-01, PRV-01):

- Web sitesindeki sohbet asistanının ilk mesajında yapay zekâ bilgilendirmesi. Araç, herkese açık bir
  sayfayı yalıtılmış bir masaüstü tarayıcıda bir kez açar, tanıdığı bir sohbet aracını kendi düğmesiyle
  başlatır. İlk görünen mesajın, aracın başlığının ya da düğmesinin ziyaretçiye bir yapay zekâ ile
  konuştuğunu söyleyip söylemediğini İngilizce, Felemenkçe, Fransızca, İsveççe ve Almanca ifade
  listeleriyle kaydeder. Madde 50(1) ile birlikte Madde 50(5), zamanlama unsuru: taslak eşleme.
- Kontrol edebileceğiniz kanıt: sohbet aracına kırpılmış, içindeki her görselin karartıldığı bir ekran
  görüntüsü, gösterildiği hâliyle metinler, sayfa adresi ve her öğenin SHA-256 özeti.
- Adlar: aracın kurallarının ilk mesajda, başlıkta ya da düğmede tespit ettiği bir ad, saklanan metinde
  [name] ile değiştirilir, ekran görüntüsünde karartılır. Kişisel görünen ama kuralların ayırt edemediği
  bir ad içeren selamlama olduğu gibi saklanır, inceleyen kişiye işaretlenir; o kişi yayından önce karar
  verir.

**Uygulanmış yazılım, test edilmiş: yayından önce insan incelemesi** (GOV-01, GOV-02, GOV-03):

- Ekibimizden bir kişi kanıtı okur; her gözlemi onaylar, reddeder ya da geri gönderir. Onay olmadan hiçbir
  şey yayımlanmaz; yayımlanan içerik özetiyle kilitlenir. Rapor, her sayfasında özetle, Türkçe ve
  İngilizce üretilir.
- İnceleyen kişi ActEvidence ekibinin bir üyesidir; kim olduğu ve geçmişi Hakkımızda sayfasındadır.
  İnceleme, açıklık ya da erişilebilirlik için ayrı bir değerlendirme kaydetmez.

### Bugün kapsam dışı

- Mobil web görünümleri ve yerel (native) uygulamalar (TRN-01g, TRN-01h). Masaüstü tarayıcı sonucu, mobil
  ya da uygulama sonucu değildir.
- İncelenen sayfanın dışındaki sayfalar, giriş gerektiren alanlar, çok adımlı akışlar, sesli asistanlar ve
  telefon hatları (TRN-01i).
- Geç yüklenen, kaydırmayla ya da çerez onayından sonra açılan sohbet araçları ile aracın tanımadığı
  tedarikçilerin araçları (TRN-01a, TRN-01j, TRN-01k). Araç bir sohbet aracı görmediğinde rapor o
  yüklemede görülmediğini söyler, asistan olmadığını değil.
- Türkçe ya da yukarıdaki beş dilin dışındaki bilgilendirmeler (TRN-01d).
- Ziyaretçi yazdıktan sonra asistanın söyledikleri. Araç bir sohbete hiçbir zaman yazmaz (SAF-01).
- Sağlayıcı (provider) ya da uygulayıcı (deployer) rolleri, müşteri beyanları ve belgeler (ROLE-01,
  DOC-01). Rapor bunların hiçbirini kaydetmez. Bunlar için belgelenmiş bir el yordamı yoktur.
- Duygu tanıma ve biyometrik sınıflandırma, Madde 50(3) (TRN-03).
- Madde 50(4) kapsamındaki deepfake bilgilendirmesi ile aynı fıkradaki ayrı yükümlülük olan, kamu yararını
  ilgilendiren konularda kamuoyunu bilgilendirmek için yayımlanan yapay zekâ ile üretilmiş ya da
  değiştirilmiş metnin bilgilendirmesi. Bu ikincisinin istisnası, insan incelemesinden ya da editoryal
  denetimden geçmiş, yayımından bir gerçek ya da tüzel kişinin editoryal sorumluluk taşıdığı metinleri
  kapsar (TRN-04).
- Yapay zekâ ile üretilmiş ses, görsel, video ya da metnin makine tarafından okunabilir işaretlenmesi,
  Madde 50(2) (TRN-02).

### Planlanan ve önerilen, bugün sunulmuyor

- **Yol haritasında:** görsel üst verisindeki yapay zekâ işaretinin okunması. Bu, bir dosyada işaretin
  bulunduğunu gösterir; sesi, videoyu ya da metni, Madde 50(2)'de tarif edilen dayanıklılığı ve birlikte
  çalışabilirliği kapsamaz.
- **Denetimin önerdiği, henüz takvime alınmamış:** otomatik kontrolde Türkçe bilgilendirme ifadeleri ve
  mobil web görünümü. (Türkçe ifadeler için bir kod değişikliği motor düzeltme PR'ında öneriliyor;
  yayımlanana kadar canlı hizmette yoktur.)

### Kapsam sınırları bloğu (ana sayfa ve fiyat girdisi)

> İnceleme; Yapay Zekâ Yasası kapsamında risk sınıflandırması, veri yönetişimi denetimi, hukuki görüş ya
> da uyum sertifikası sağlamaz. Hukuki sonuçlar nitelikli bir avukatı, daha geniş değerlendirmeler ilgili
> alanda yetkin uzmanları gerektirir.

---

## Draft legal mapping notes (for qualified expert review)

Text used: Article 50, consolidated version of 27 July 2026, AI Act Service Desk
(https://ai-act-service-desk.ec.europa.eu/en/ai-act/article-50).

| Wording above | Paragraph(s) | Why the mapping is only a draft |
|---|---|---|
| First-message AI disclosure, timing | 50(1) with 50(5) | 50(1) binds the provider; whether the reviewed organisation is the provider is a legal question the review does not answer. The "obvious" exception in 50(1) is not assessed |
| Clear and distinguishable, accessibility | 50(5) | Not checked by software and not recorded by the reviewer; listed as not covered |
| Emotion recognition, biometric categorisation | 50(3) | Not covered; no declaration procedure exists |
| Deepfakes, and public-interest text with the editorial exception | 50(4) | Not covered; the two provisions are kept apart in the copy, and the exception's editorial-responsibility condition is stated |
| Machine-readable marking | 50(2) | Not covered; a future image-metadata reader would cover one medium and one method |
