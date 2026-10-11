// Fiyatlar sayfasının metinleri. Hizmet adları, fiyatlar, birimler ve notlar burada değil:
// src/config/pricing.ts içinde durur, sayfa onları usePricing() ile okur. Bu dosyaya fiyat yazmayın.
import type { Copy } from '..';

export const pricingPage: Copy['pricingPage'] = {
  meta: {
    title: 'Madde 50 Hizmet Fiyatları',
    description:
      'Madde 50 incelemesi, gözetimli ön tarama, uygulama desteği ve Madde 50 atölyesinin mevcut fiyatları. Diğer kurumsal eğitimler ayrıca tekliflendirilir.',
  },
  hero: {
    eyebrow: 'Fiyatlar',
    title: 'Madde 50 hizmetleri ve mevcut fiyatlar.',
    lede: 'Bu fiyatlar, kapsamı belirli Madde 50 hizmetlerimiz içindir. Yeni kurumsal yapay zekâ programları için özel teklif hazırlanır; aşağıdaki atölye fiyatı bu programlara uygulanmaz.',
  },
  list: {
    title: 'Hizmetler ve fiyatlar',
  },
  descriptions: {
    scan: 'Gözetimli ilk kontrolü e-postayla talep edin. Başlamadan önce uygunluğu, herkese açık sayfayı ve desteklenen sohbet aracını teyit ederiz. Anında sonuç veren bir tarama değildir; kanıtlar yayından önce bir kişi tarafından incelenir, teslimat elle düzenlenir.',
    review:
      'Web sitenizin herkese açık bir sayfasındaki sohbet asistanı, yalıtılmış bir masaüstü tarayıcıda kaydedilir; ekibimizden bir kişi inceler. Özetle kilitlenmiş bulgu ve kanıt raporunu Türkçe ve İngilizce alırsınız.',
    additionalSystem: 'Aynı çalışma kapsamında incelenen her ek sayfa için.',
    implementation:
      'İlk mesajı değiştirirken ekibinize destek oluruz. Örneğin yeni metni okur ya da yayın sonrasında sayfayı yeniden kontrol ederiz.',

    training:
      'Türkçe ya da İngilizce mevcut uygulamalı Madde 50 atölyesi. Bu sabit fiyat yalnızca bu atölye içindir; diğer kurumsal yapay zekâ programları ayrıca tekliflendirilir.',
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
    trainingLink: 'Kurumsal eğitim · teklif talep edin',
  },
};
