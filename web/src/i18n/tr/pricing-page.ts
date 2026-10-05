// Fiyatlar sayfasının metinleri. Hizmet adları, fiyatlar, birimler ve notlar burada değil:
// src/config/pricing.ts içinde durur, sayfa onları usePricing() ile okur. Bu dosyaya fiyat yazmayın.
import type { Copy } from '..';

export const pricingPage: Copy['pricingPage'] = {
  meta: {
    title: 'Fiyatlar',
    description:
      'ActEvidence fiyatları: ön tarama, Madde 50 İncelemesi, uygulama desteği ve ekip eğitimi. Fiyat, iş başlamadan önce yazılı olarak teyit edilir.',
  },
  hero: {
    eyebrow: 'Fiyatlar',
    title: 'Tüm hizmetler ve fiyatları tek sayfada.',
    lede: 'Ön taramayla başlayabilir ya da doğrudan tek bir sistemin incelemesini isteyebilirsiniz. Her hizmetin neyi kapsadığını ve fiyatını aşağıda bulabilirsiniz.',
  },
  list: {
    title: 'Hizmetler ve fiyatlar',
  },
  descriptions: {
    scan: 'Herkese açık ana sayfanızdaki sohbet asistanının ilk mesajında yapay zekâ olduğunu söyleyip söylemediğine ilk bakış. Yayımlanmadan önce ekibimizden bir kişi inceler.',
    review:
      'Web sitenizin herkese açık bir sayfasındaki sohbet asistanı, yalıtılmış bir masaüstü tarayıcıda kaydedilir; ekibimizden bir kişi inceler. Özetle kilitlenmiş bulgu ve kanıt raporunu Türkçe ve İngilizce alırsınız.',
    additionalSystem: 'Aynı çalışma kapsamında incelenen her ek sayfa için.',
    implementation:
      'İlk mesajı değiştirirken ekibinize destek oluruz. Örneğin yeni metni okur ya da yayın sonrasında sayfayı yeniden kontrol ederiz.',

    training:
      'Ürün, mühendislik, UX, destek, pazarlama ve uyum ekipleri için uygulamalı Madde 50 atölyesi. Türkçe ya da İngilizce.',
  },
  /** Gelecekteki hizmetler; fiyatsız listelenir. */
  future: {
    title: 'Planlanıyor; henüz sunulmuyor, fiyatlandırılmadı',
    items: [
      'Sürekli izleme: aynı incelemenin kararlaştırılan aralıkla tekrarı. Otomatik değişiklik uyarısı yoktur.',
      'Ajanslar için beyaz etiket: ajans markalı rapor. Bugün her PDF ActEvidence adını taşır.',
    ],
  },
  /** Yalnızca Madde 50 İncelemesi girdisinin altında gösterilir. */
  reviewScopeLimits:
    'İnceleme; Yapay Zekâ Yasası kapsamında risk sınıflandırması, veri yönetişimi denetimi, hukuki görüş ya da uyum sertifikası sağlamaz. Hukuki sonuçlar nitelikli bir avukatı, daha geniş değerlendirmeler ilgili alanda yetkin uzmanları gerektirir.',
  how: {
    title: 'Fiyatlandırma nasıl işler',
    items: [
      'Çalışmanızın fiyatını, iş başlamadan önce yazılı olarak teyit ederiz.',
      'Kapsam kontrolü sayfayı, sohbet aracını ve nihai fiyatı netleştirir.',
      'Siz onaylamadan hiçbir şey planlanmaz, hiçbir ücret alınmaz.',
    ],
  },
  final: {
    title: 'Kapsam kontrolüyle başlayın.',
    text: 'İncelenmesini istediğiniz, sohbet asistanının bulunduğu sayfayı bize yazın. Size önerdiğimiz kapsamı ve fiyatı iletelim.',
    cta: 'Kapsam kontrolü talep edin',
    reviewLink: 'Madde 50 İncelemesi hakkında',
    trainingLink: 'Ekip eğitimi hakkında',
  },
};
