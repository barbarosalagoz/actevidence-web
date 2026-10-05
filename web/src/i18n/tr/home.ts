import type { Copy } from '..';

export const home: Copy['home'] = {
  meta: {
    title: 'ActEvidence · Madde 50 incelemesi ve uygulamalı eğitim',
    description:
      'Uygulamalı Madde 50 eğitimi ile web sitenizin herkese açık bir sayfasındaki sohbet asistanı için yayından önce insan incelemesinden geçen bir Madde 50 incelemesi. Hukuki görüş değildir.',
  },
  hero: {
    eyebrow: 'AB Yapay Zekâ Yasası · Madde 50 şeffaflığı',
    title: 'Müşteriyle konuşan yapay zekâ için Madde 50 incelemesi ve uygulamalı eğitim.',
    lede: 'ActEvidence, ekiplerin yapay zekâ sistemleri için hangi Madde 50 şeffaflık sorularının geçerli olduğunu anlamasına yardımcı olur; herkese açık bir sayfadaki sohbet asistanının ziyaretçiye ne gösterdiğini kaydeder ve incelenenin özetle kilitlenmiş kanıtını saklar.',
    primaryCta: 'Madde 50 incelemesi talep edin',
    secondaryCta: 'Ekip atölyesi planlayın',
    note: 'Teknik hazırlık hizmetidir, hukuki görüş değildir.',
  },
  reportCard: {
    title: 'Ana sayfadaki sohbet asistanı',
    meta: 'Örnek Perakende (kurgusal) · herkese açık tek sayfa · masaüstü',
    // Etiket ve değer; gerçek raporun bulgu alanlarıyla aynı sırada.
    rows: [
      ['Yapay zekâ asistanı olması muhtemel', 'Evet'],
      ['İlk mesajda yapay zekâ bilgilendirmesi', 'Yok'],
      ['Ziyaretçi için açık', 'Hayır'],
      ['Sohbet aracı', 'Intercom'],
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
        text: 'İlk mesajdaki bilgilendirmenin geliştirme tarafında ne anlama geldiğini öğrenin. Hangi soruların sohbet aracı tedarikçinize ait olduğunu görün.',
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
    title: 'Herkese açık tek bir sayfadaki sohbet asistanı, ziyaretçinin gördüğü hâliyle.',
    intro: 'İnceleme bir politika belgesine değil, sayfanın gösterdiğine bakar:',
    items: [
      'Web sitenizin herkese açık bir sayfası, yalıtılmış bir masaüstü tarayıcıda bir kez yüklenir',
      'Aracımızın tanıdığı bir tedarikçinin sohbet aracı, kendi düğmesiyle açılır',
      'İlk mesajı, başlığı ve düğme metni; İngilizce, Felemenkçe, Fransızca, İsveççe, Almanca ya da Türkçe',
      'Kanıt olarak maskelenmiş bir ekran görüntüsü ve metinler; yayından önce ekibimizden bir kişi inceler',
    ],
  },
  steps: {
    eyebrow: 'Nasıl çalışır',
    title: 'Tara → Doğrula → Düzelt → Kanıtla',
    items: [
      {
        name: 'Tara',
        text: 'Aracımız sayfayı yalıtılmış bir masaüstü tarayıcıda açar, sohbet aracını başlatır.',
      },
      {
        name: 'Doğrula',
        text: 'Ekibimizden bir kişi kanıtı okur; gözlemi onaylar ya da reddeder.',
      },
      {
        name: 'Düzelt',
        text: 'İlk mesajda neyi değiştireceğinize siz karar verirsiniz. Sonrasında sayfayı yeniden kontrol edebiliriz.',
      },
      {
        name: 'Kanıtla',
        text: 'Özetle kilitlenmiş bulgu ve kanıt raporu elinizde kalır; Türkçe ve İngilizce.',
      },
    ],
  },
  receive: {
    eyebrow: 'Neler teslim ediyoruz',
    title: 'Ekibinizin harekete geçebileceği bir rapor.',
    intro: 'Her inceleme yazılı bir raporla biter: gözlem, özetli kanıt; insan onayından sonra yayımlanır.',
    cta: 'Örnek raporu görün',
    pricingCta: 'Fiyatları görün',
    limitsTitle: 'İnceleme neleri sağlamaz',
    limits:
      'İnceleme; Yapay Zekâ Yasası kapsamında risk sınıflandırması, veri yönetişimi denetimi, hukuki görüş ya da uyum sertifikası sağlamaz. Hukuki sonuçlar nitelikli bir avukatı, daha geniş değerlendirmeler ilgili alanda yetkin uzmanları gerektirir.',
  },
  applicability: {
    eyebrow: 'Uygulama alanı',
    title: 'Madde 50, her yapay zekâ kullanımına aynı şekilde uygulanmaz.',
    text: 'Bir yükümlülüğün sizi ilgilendirip ilgilendirmediği üç şeye bağlıdır. İnceleme bunlara karar vermez: yazıya dökün, avukatınızla birlikte kontrol edin.',
    factors: [
      {
        title: 'Sistem',
        text: 'Ne yaptığı: insanlarla doğrudan etkileşime girmek, sentetik içerik üretmek, duyguları tanımak, insanları biyometrik verilerle kategorilere ayırmak, deepfake ya da kamu yararını ilgilendiren metin üretmek.',
      },
      {
        title: 'Rol',
        text: 'Madde 50 bazı yükümlülükleri yapay zekâ sistemlerinin sağlayıcılarına (provider), bazılarını uygulayıcılarına (deployer) yükler. Aynı şirket bunlardan biri, diğeri ya da ikisi birden olabilir.',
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
    title: 'Tek bir sayfayla başlayın.',
    text: 'Sohbet asistanının bulunduğu sayfayı yazın. Önce bir kapsam kontrolü yaparız. Sayfayı, aracı ve fiyatı birlikte netleştiririz.',
    primaryCta: 'Madde 50 incelemesi talep edin',
    secondaryCta: 'Ekip atölyesi planlayın',
  },
};
