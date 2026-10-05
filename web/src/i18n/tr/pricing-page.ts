// Fiyatlar sayfasının metinleri. Hizmet adları, fiyatlar, birimler ve notlar burada değil:
// src/config/pricing.ts içinde durur, sayfa onları usePricing() ile okur. Bu dosyaya fiyat yazmayın.
import type { Copy } from '..';

export const pricingPage: Copy['pricingPage'] = {
  meta: {
    title: 'Fiyatlar',
    description:
      'ActEvidence fiyatları: ön tarama, Madde 50 İncelemesi, uygulama desteği, sürekli izleme ve ekip eğitimi. Fiyat, iş başlamadan önce yazılı olarak teyit edilir.',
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
    scan: 'Herkese açık web sitenizdeki yapay zekâ asistanının kendini nasıl tanıttığına ilk bakış. Size göndermeden önce bir uzman kontrol eder.',
    review:
      'Müşteriyle buluşan tek bir yapay zekâ sistemini ya da akışını, kullanıcının gördüğü hâliyle bir kişi inceler. Öncelik sırasına göre adımları içeren bir bulgu ve kanıt raporu alırsınız.',
    additionalSystem: 'Aynı çalışma kapsamında incelenen her ek sistem ya da akış için.',
    implementation:
      'Adımları uygularken ekibinize destek oluruz. Örneğin güncellenen bilgilendirme metnini inceler ya da yayın sonrasında akışı yeniden kontrol ederiz.',
    monitoring: 'Yeni bir sürüm kullanıcının gördüğünü değiştirdiğinde bunu fark edersiniz.',
    training:
      'Ürün, mühendislik, UX, destek, pazarlama ve uyum ekipleri için uygulamalı Madde 50 atölyesi. Türkçe ya da İngilizce.',
    whiteLabel: 'Raporu kendi müşterilerine kendi markasıyla sunan ajanslar için.',
  },
  /** Yalnızca Madde 50 İncelemesi girdisinin altında gösterilir. */
  reviewScopeLimits:
    'İnceleme; Yapay Zekâ Yasası kapsamında risk sınıflandırması, veri yönetişimi denetimi, hukuki görüş ya da uyum sertifikası sağlamaz. Hukuki sonuçlar nitelikli bir avukatı, daha geniş değerlendirmeler ilgili alanda yetkin uzmanları gerektirir.',
  how: {
    title: 'Fiyatlandırma nasıl işler',
    items: [
      'Çalışmanızın fiyatını, iş başlamadan önce yazılı olarak teyit ederiz.',
      'Kapsam kontrolü sistemi, akışı ve nihai fiyatı netleştirir.',
      'Siz onaylamadan hiçbir şey planlanmaz, hiçbir ücret alınmaz.',
    ],
  },
  final: {
    title: 'Kapsam kontrolüyle başlayın.',
    text: 'İncelenmesini istediğiniz yapay zekâ sistemini ya da akışını bize anlatın. Size önerdiğimiz kapsamı ve fiyatı iletelim.',
    cta: 'Kapsam kontrolü talep edin',
    reviewLink: 'Madde 50 İncelemesi hakkında',
    trainingLink: 'Ekip eğitimi hakkında',
  },
};
