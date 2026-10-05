# Article 50 review: evidence-based scope wording (EN and TR)

Drafted 2026-10-05 from `docs/actevidence-capability-audit-2026-10-05.md` (commit `a89a8ce`). Every
sentence under "What the review covers today" is backed by code and by tests executed that day; the
control ids refer to `docs/article-50-control-matrix.csv`. Legal references are **drafts for review by
qualified legal counsel**, not legal conclusions. The wording follows the site's content rules
(`web/scripts/content-rules.mjs`): no certification, guarantee or completeness claims; Turkish role terms
carry the English term in brackets at first use on a page.

---

## English

### What the review covers today

Automated check, then human review (TRN-01, EVD-01, GOV-02, GOV-03):

- **First-message AI disclosure in a website chat assistant.** We load one page of your public website
  in an isolated desktop browser, open the chat widget by its own launcher, and record whether the first
  visible message, the widget header or the launcher says the visitor is talking to an AI, in English,
  Dutch, French, Swedish or German. This relates to Article 50(1) read with Article 50(5), the timing
  element ("at the latest at the time of the first interaction"). Draft mapping, for counsel's review.
- **Evidence you can check.** For each observation: a screenshot cropped to the widget with every image and
  staff name blacked out, the texts as shown, the page address, and a SHA-256 hash of each item.
- **A person decides before anything is reported.** Every observation waits in a review queue. A report is
  built only from observations a member of our team has approved, is approved against its hash, released
  with a typed confirmation, and rendered in English and Turkish with the hash on every page. The reviewer
  is a member of the ActEvidence team; who that is, and their background, is stated on the About page.

Human review of captured evidence (no automated check exists):

- Whether the disclosure is clear and distinguishable and how it is placed, judged from the masked desktop
  screenshot and the recorded texts (Article 50(5), draft mapping). Contrast, font size and screen-reader
  exposure are not measured.
- The provider or deployer role for the reviewed system, written down as an assumption for confirmation
  with qualified legal counsel. The review does not determine roles.

Declared by you, not verified by us:

- Whether you use emotion recognition or biometric categorisation (Article 50(3), draft mapping). A
  questionnaire records what you declare. Neither the questionnaire nor a website scan shows that such a
  feature is absent.
- Whether you publish deepfakes, or AI-generated or manipulated text to inform the public on matters of
  public interest (Article 50(4), draft mapping). Where you declare such content, we check the disclosure
  you show for it. The paragraph has exceptions, for example content that has undergone human review or
  editorial control; we record which exception you rely on, we do not decide whether it applies. This is
  not a general labelling requirement for all AI content.

### What the review does not cover

- Mobile web viewports and native applications: not tested today. A desktop browser result is not a
  mobile or app result.
- Pages beyond the one reviewed, logged-in areas, multi-step journeys, voice agents and telephone lines.
- Chat widgets that load late, on scroll or after cookie consent: when we see no widget, the report says
  "none seen in this load", not "no assistant".
- Disclosures in Turkish or other languages outside the five above: detected only by a person reading the
  evidence.
- What the assistant says after a visitor writes to it: we never type into a chat.
- Machine-readable marking of AI-generated audio, image, video or text (Article 50(2)): no check exists.
- AI Act risk classification, data-governance audits, legal opinions and compliance certificates. Legal
  conclusions require qualified legal counsel; broader assessments require appropriately qualified
  specialists.

### Planned (not available today)

- Turkish disclosure wording in the automated check.
- A mobile web viewport in the automated check.
- Reading an AI-generated mark in image metadata. This would show that a mark is present in a file; it
  would not cover audio, video or text, or the robustness and interoperability that Article 50(2) describes.

### Scope-limits block (home page and the pricing entry)

> The review does not provide AI Act risk classification, data-governance audits, legal opinions or a
> compliance certificate. Legal conclusions require qualified legal counsel; broader assessments require
> appropriately qualified specialists.

---

## Türkçe

### İnceleme bugün neleri kapsıyor

Otomatik kontrol, ardından insan incelemesi (TRN-01, EVD-01, GOV-02, GOV-03):

- **Web sitesindeki sohbet asistanının ilk mesajında yapay zekâ bilgilendirmesi.** Herkese açık web
  sitenizin bir sayfasını yalıtılmış bir masaüstü tarayıcıda açarız, sohbet aracını kendi düğmesiyle
  başlatırız. İlk görünen mesajın, aracın başlığının ya da düğmesinin ziyaretçiye bir yapay zekâ ile
  konuştuğunu söyleyip söylemediğini kaydederiz: İngilizce, Felemenkçe, Fransızca, İsveççe ya da Almanca
  olarak. Bu gözlem, Madde 50(1) ile birlikte Madde 50(5)'teki zamanlama unsuruna ("en geç ilk etkileşim
  anında") ilişkindir. Taslak eşleme; avukat incelemesi içindir.
- **Kontrol edebileceğiniz kanıt.** Her gözlem için: sohbet aracına kırpılmış, içindeki her görselin ve
  personel adının karartıldığı bir ekran görüntüsü, gösterildiği hâliyle metinler, sayfa adresi ve her
  öğenin SHA-256 özeti.
- **Hiçbir şey raporlanmadan önce bir kişi karar verir.** Her gözlem bir inceleme kuyruğunda bekler. Rapor
  yalnızca ekibimizden bir kişinin onayladığı gözlemlerden oluşturulur, özetiyle onaylanır, yazılı bir onay
  cümlesiyle yayımlanır; Türkçe ve İngilizce olarak, her sayfasında özetle üretilir. İnceleyen kişi
  ActEvidence ekibinin bir üyesidir; kim olduğu ve geçmişi Hakkımızda sayfasında yazar.

Toplanan kanıtın insan tarafından incelenmesi (otomatik kontrol yoktur):

- Bilgilendirmenin açık ve ayırt edilebilir olup olmadığı ile nasıl yerleştirildiği; maskelenmiş masaüstü
  ekran görüntüsünden ve kaydedilen metinlerden değerlendirilir (Madde 50(5), taslak eşleme). Kontrast,
  yazı boyutu ve ekran okuyucu erişimi ölçülmez.
- İncelenen sistem için sağlayıcı (provider) ya da uygulayıcı (deployer) rolü; nitelikli bir avukatla
  teyit edilmek üzere varsayım olarak yazıya dökülür. İnceleme rolü belirlemez.

Sizin beyan ettiğiniz, bizim doğrulamadığımız konular:

- Duygu tanıma ya da biyometrik sınıflandırma kullanıp kullanmadığınız (Madde 50(3), taslak eşleme).
  Beyanınızı bir soru formu kaydeder. Ne soru formu ne de web sitesi taraması böyle bir özelliğin
  bulunmadığını gösterir.
- Deepfake içerik ya da kamu yararını ilgilendiren konularda kamuoyunu bilgilendirmek için yapay zekâ ile
  üretilmiş ya da değiştirilmiş metin yayımlayıp yayımlamadığınız (Madde 50(4), taslak eşleme). Böyle bir
  içerik beyan ettiğinizde, onun için gösterdiğiniz bilgilendirmeyi kontrol ederiz. Bu fıkranın
  istisnaları vardır; örneğin insan incelemesinden ya da editoryal denetimden geçmiş içerik. Hangi
  istisnaya dayandığınızı kaydederiz, istisnanın uygulanıp uygulanmadığına karar vermeyiz. Bu, tüm yapay
  zekâ içerikleri için genel bir etiketleme zorunluluğu değildir.

### İnceleme neleri kapsamıyor

- Mobil web görünümleri ve yerel (native) uygulamalar: bugün test edilmiyor. Masaüstü tarayıcı sonucu,
  mobil ya da uygulama sonucu değildir.
- İncelenen sayfanın dışındaki sayfalar, giriş gerektiren alanlar, çok adımlı akışlar, sesli asistanlar ve
  telefon hatları.
- Geç yüklenen, kaydırmayla ya da çerez onayından sonra açılan sohbet araçları: araç görmediğimizde rapor
  "bu yüklemede görülmedi" der, "asistan yok" demez.
- Türkçe ya da yukarıdaki beş dilin dışındaki bilgilendirmeler: yalnızca kanıtı okuyan bir kişi tarafından
  fark edilir.
- Ziyaretçi yazdıktan sonra asistanın söyledikleri: bir sohbete hiçbir zaman yazmayız.
- Yapay zekâ ile üretilmiş ses, görsel, video ya da metnin makine tarafından okunabilir işaretlenmesi
  (Madde 50(2)): bu kontrol yoktur.
- Yapay Zekâ Yasası kapsamında risk sınıflandırması, veri yönetişimi denetimi, hukuki görüş ve uyum
  sertifikası. Hukuki sonuçlar nitelikli bir avukatı, daha geniş değerlendirmeler ilgili alanda yetkin
  uzmanları gerektirir.

### Planlanan (bugün sunulmuyor)

- Otomatik kontrolde Türkçe bilgilendirme ifadeleri.
- Otomatik kontrolde mobil web görünümü.
- Görsel üst verisindeki yapay zekâ işaretinin okunması. Bu, bir dosyada işaretin bulunduğunu gösterir;
  sesi, videoyu ya da metni, Madde 50(2)'de tarif edilen dayanıklılığı ve birlikte çalışabilirliği
  kapsamaz.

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
| First-message AI disclosure, timing | 50(1) with 50(5) | 50(1) binds the provider; whether the reviewed organisation is the provider is a legal question. The "obvious" exception in 50(1) is not assessed |
| Clear and distinguishable, accessibility | 50(5) | Judged by a person from a masked desktop screenshot; accessibility requirements are not measured |
| Emotion recognition, biometric categorisation | 50(3) | Declaration only; the law-enforcement exception is not assessed |
| Deepfakes, public-interest text, exceptions | 50(4) | Declaration plus a check of the shown disclosure; which exception applies is for counsel |
| Machine-readable marking | 50(2) | No check exists; any future image-metadata reader covers one medium and one method |
