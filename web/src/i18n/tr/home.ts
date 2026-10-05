import type { Copy } from '..';

export const home: Copy['home'] = {
  meta: {
    title: 'ActEvidence · Madde 50 incelemesi ve uygulamalı eğitim',
    description:
      'Müşteriyle konuşan yapay zekâ için Madde 50 incelemesi ve uygulamalı eğitim. Her bulguyu bir uzman kontrol eder. Hukuki görüş değildir.',
  },
  hero: {
    eyebrow: 'AB Yapay Zekâ Yasası · Madde 50 şeffaflığı',
    title: 'Müşteriyle konuşan yapay zekâ için Madde 50 incelemesi ve uygulamalı eğitim.',
    lede: 'Sohbet botunuzu ve yapay zekâ içeriklerinizi kullanıcının gözünden inceliyoruz. Her bulguyu bir uzman kontrol ediyor. Size bir düzeltme listesi ve tarihli bir kanıt dosyası veriyoruz.',
    primaryCta: 'Madde 50 incelemesi talep edin',
    secondaryCta: 'Ekip atölyesi planlayın',
    note: 'Teknik hazırlık hizmetidir, hukuki görüş değildir.',
  },
  reportCard: {
    title: 'Yardım merkezi sohbet asistanı',
    meta: 'Örnek Perakende (kurgusal) · Web + iOS · Uygulayıcı (deployer), muhtemelen sağlayıcı (provider)',
    rows: [
      'İlk mesajda yapay zekâ bilgilendirmesi',
      'Bilgilendirme açık ve ayırt edilebilir',
      'Web’de ve uygulamada tutarlılık',
      'Duygu tanıma: kullanılmıyor',
    ],
    caption: 'Kurgusal verilerle hazırlanmış temsili örnek.',
    captionLink: 'Örnek raporun tamamını görün',
  },
  audiences: {
    eyebrow: 'Kimler için',
    title: 'Yapay zekâyı müşterinin karşısına çıkaran ekipler için.',
    items: [
      {
        title: 'Ürün ve UX',
        text: 'Kullanıcıların yapay zekâ sistemiyle nerede, ne zaman karşılaştığını görün. O anın onlar için açık olup olmadığını değerlendirin.',
      },
      {
        title: 'Mühendislik',
        text: 'İşaretlemenin ya da bilgilendirmenin geliştirme tarafında ne anlama geldiğini öğrenin. Hangi soruların model tedarikçinize ait olduğunu görün.',
      },
      {
        title: 'Müşteri desteği',
        text: 'Müşteriler bir insanla mı yoksa bir yapay zekâ sistemiyle mi konuştuklarını sorduğunda ne söyleyeceğinizi bilin.',
      },
      {
        title: 'Pazarlama ve içerik',
        text: 'Madde 50’nin kapsadığı dar durumları, kapsamadığı gündelik yapay zekâ destekli içerikten ayırın.',
      },
      {
        title: 'Uyum ve hukuk',
        text: 'Avukatınızla görüşürken kullanabileceğiniz, yapılandırılmış ve kanıta dayalı bir başlangıç noktası edinin.',
      },
    ],
  },
  reviewed: {
    eyebrow: 'Neyi inceliyoruz',
    title: 'Müşteriyle buluşan tek bir yapay zekâ sistemi ya da akışı, kullanıcının deneyimlediği hâliyle.',
    intro: 'İnceleme bir politika belgesine değil, gerçek kullanıcı yolculuğuna bakar. Ürününüze göre tipik örnekler:',
    items: [
      'Web sitenizdeki, uygulamanızdaki ya da destek hattınızdaki sohbet veya sesli asistan',
      'Kullanıcılar için görsel, ses, video ya da metin üreten bir özellik',
      'Kullanıyorsanız duygu tanıma ya da biyometrik kategorilendirme özellikleri',
      'Deepfake içerik ya da kamu yararını ilgilendiren konularda kamuoyunu bilgilendirmek için yayımlanan, yapay zekâ ile üretilmiş metin',
    ],
  },
  steps: {
    eyebrow: 'Nasıl çalışır',
    title: 'Tara → Doğrula → Düzelt → Kanıtla',
    items: [
      {
        name: 'Tara',
        text: 'Sistemi ve bağlamını ortaya koyarız: kim sağlıyor, kim kullanıma sunuyor, kullanıcılar onunla nerede karşılaşıyor.',
      },
      {
        name: 'Doğrula',
        text: 'Kullanıcının gördüğü akışı adım adım izleriz. Akışla ilgili Madde 50 sorularına göre kanıt kaydederiz.',
      },
      {
        name: 'Düzelt',
        text: 'Öncelik sırasına göre, uygulanabilir adımları birlikte belirleriz: metin, yerleşim, zamanlama, işaretleme ve sorumlular.',
      },
      {
        name: 'Kanıtla',
        text: 'Elinizde bir bulgu ve kanıt raporu kalır. Kurum içinde paylaşabilir, ürün değiştiğinde yeniden bakabilirsiniz.',
      },
    ],
  },
  receive: {
    eyebrow: 'Neler teslim ediyoruz',
    title: 'Ekibinizin harekete geçebileceği bir rapor.',
    intro: 'Her inceleme yazılı bir raporla ve raporu birlikte ele aldığımız bir görüşmeyle biter.',
    cta: 'Örnek raporu görün',
    pricingCta: 'Fiyatları görün',
    limitsTitle: 'İnceleme neleri sağlamaz',
    limits:
      'İnceleme; Yapay Zekâ Yasası kapsamında risk sınıflandırması, veri yönetişimi denetimi, hukuki görüş ya da uyum sertifikası sağlamaz. Hukuki sonuçlar nitelikli bir avukatı, daha geniş değerlendirmeler ilgili alanda yetkin uzmanları gerektirir.',
  },
  applicability: {
    eyebrow: 'Uygulama alanı',
    title: 'Madde 50, her yapay zekâ kullanımına aynı şekilde uygulanmaz.',
    text: 'Bir yükümlülüğün sizi ilgilendirip ilgilendirmediği üç şeye bağlıdır. İnceleme, bunları açık varsayımlar olarak yazıya dökerek başlar. Böylece avukatınızla birlikte kontrol edebilirsiniz.',
    factors: [
      {
        title: 'Sistem',
        text: 'Ne yaptığı: insanlarla doğrudan etkileşime girmek, sentetik içerik üretmek, duyguları tanımak, insanları biyometrik verilerle kategorilere ayırmak, deepfake ya da kamu yararını ilgilendiren metin üretmek.',
      },
      {
        title: 'Rol',
        text: 'Madde 50 bazı yükümlülükleri yapay zekâ sistemlerinin sağlayıcılarına, bazılarını uygulayıcılarına yükler. Aynı şirket bunlardan biri, diğeri ya da ikisi birden olabilir.',
      },
      {
        title: 'Kullanım senaryosu',
        text: 'Bağlam önemlidir. İstisnalar vardır. Örneğin kişinin bir yapay zekâ sistemiyle etkileşimde olduğu açıkça belliyse ya da yapay zekâ ile üretilmiş metin insan incelemesinden veya editoryal kontrolden geçtiyse.',
      },
    ],
    timing:
      'Madde 50, 2 Ağustos 2026’dan beri uygulanıyor. Avrupa Komisyonu’na göre sınırlı bir geçiş süresi yalnızca Madde 50(2)’deki makine tarafından okunabilir işaretleme yükümlülüğü için geçerlidir. Bu süre, 2 Ağustos 2026’dan önce piyasaya arz edilmiş yapay zekâ sistemlerini kapsar. Bu sistemlerin sağlayıcıları 2 Aralık 2026’dan itibaren yükümlülüğe uymak zorundadır.',
    sourceLabel: 'Kaynak:',
    // Ardından SSS sayfasının son güncellenme tarihi gelir (src/config/site.ts içindeki officialSources).
    timingSource: 'Avrupa Komisyonu SSS sayfası, güncelleme:',
    link: 'Okuyun: Uygulamada Madde 50',
  },
  training: {
    eyebrow: 'Ekip eğitimi',
    title: 'Düzeltmeye başlamadan önce ortak bir anlayış oluşturun.',
    text: 'Ürün, mühendislik, UX, destek, pazarlama ve uyum ekipleri için uygulamalı bir atölye. İngilizce ya da Türkçe.',
    cta: 'Atölyeyi inceleyin',
  },
  final: {
    title: 'Tek bir sistemle başlayın.',
    text: 'Hangi yapay zekâ sistemini ya da akışı incelememizi istediğinizi yazın. Önce bir kapsam kontrolü yaparız. Sistemi, akışı ve fiyatı birlikte netleştiririz.',
    primaryCta: 'Madde 50 incelemesi talep edin',
    secondaryCta: 'Ekip atölyesi planlayın',
  },
};
