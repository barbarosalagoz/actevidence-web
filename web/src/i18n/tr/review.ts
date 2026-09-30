import type { Copy } from '..';

export const review: Copy['review'] = {
  meta: {
    title: 'Madde 50 İncelemesi',
    // {Unit} ve {price}, src/config/pricing.ts dosyasından doldurulur (pages/article-50-review/description.ts).
    description:
      'Yapay zekâ sisteminiz için insan eliyle yapılan Madde 50 şeffaflık incelemesi. {Unit} {price} fiyatlarla, KDV hariç. Hukuki görüş değildir.',
  },
  hero: {
    eyebrow: 'Madde 50 İncelemesi',
    title: 'Müşteriyle buluşan tek bir yapay zekâ sistemi için kapsamı belirli bir inceleme.',
    lede: 'Kullanıcılarınızın gerçekte ne gördüğünü bir araç değil, bir insan inceler. İlgili Madde 50 sorularını, her gözlemin dayandığı kanıtı ve öncelik sırasına göre sonraki adımları alırsınız.',
    cta: 'Kapsam kontrolü talep edin',
    sampleCta: 'Örnek raporu görün',
  },
  // Tutarlar src/config/pricing.ts dosyasındadır; burada yalnızca çevresindeki sözler yer alır.
  price: {
    label: 'Fiyat',
    note: 'Kapsam teyidine bağlıdır. Kapsam kontrolünde sistemi, akışı, kanalları ve nihai fiyatı netleştiririz.',
    allPrices: 'Tüm fiyatlar',
  },
  examples: {
    title: 'Tek bir sistem ya da akış neye benzeyebilir',
    note: 'Temsili örnekler',
    items: [
      'Yardım merkezinizdeki sohbet asistanı: web’de ve mobil uygulamada',
      'Destek hattınızı yanıtlayan sesli asistan',
      'Ürün içinde kullanıcılar için görsel üreten bir özellik',
      'Kamu yararını ilgilendiren konularda, taslağı yapay zekâ ile hazırlanan bir bülten',
    ],
  },
  deliverablesTitle: 'Neler teslim ediyoruz',
  // Ana sayfada da gösterilir.
  deliverables: [
    {
      title: 'Kapsam ve rol varsayımları',
      text: 'Sistem, akış, pazarlar ve rolünüz: sağlayıcı (provider), uygulayıcı (deployer) ya da ikisi birden. Hepsi, teyit edilecek varsayımlar olarak yazıya dökülür.',
    },
    {
      title: 'İncelenen kullanıcı akışı',
      text: 'Kullanıcının izlediği yol, adım adım. Belirtilen tarihlerde ve kanallarda incelendiği hâliyle.',
    },
    {
      title: 'Kanıt notları',
      text: 'Her adımda ne gözlemlendiği. Gözlemi destekleyen ekran görüntüsüne, mesaja ya da üst veriye atıfla.',
    },
    {
      title: 'İlgili Madde 50 soruları',
      text: 'Bu sistem ve rol için geçerli şeffaflık soruları. Değerlendirilip kapsam dışı bırakılanlar da gerekçesiyle yer alır.',
    },
    {
      title: 'Öncelik sırasına göre adımlar',
      text: 'Uygulanabilir sonraki adımlar, öncelik sırasıyla. Her adım ilgili bulguya ve önerilen bir sorumluya bağlanır.',
    },
    {
      title: 'Değerlendirme görüşmesi',
      text: 'Bulguları ekibinizle birlikte ele aldığımız, raporla ilgili sorularınızı yanıtladığımız bir görüşme.',
    },
  ],
  process: {
    title: 'İnceleme nasıl ilerler',
    // Ardından adım numarası gelir: "Adım 1".
    stepLabel: 'Adım',
    steps: [
      {
        title: 'Kapsam kontrolü',
        text: 'Sistemi ve kullanıcıların onunla nerede karşılaştığını anlatırsınız. Kapsamı, rol varsayımlarını ve fiyatı yazılı olarak teyit ederiz.',
      },
      {
        title: 'İnceleme',
        text: 'Üzerinde anlaştığımız akışı, anlaştığımız kanallarda bir kullanıcı gibi izleriz. Her adımda kanıt kaydederiz.',
      },
      {
        title: 'Rapor',
        text: 'Bulgu ve kanıt raporunu alırsınız. Rapor, örnek raporla aynı yapıdadır.',
      },
      {
        title: 'Değerlendirme görüşmesi',
        text: 'Bulguları birlikte ele alırız. Her adımın takvimini kapsam kontrolünde kararlaştırırız.',
      },
    ],
  },
  needs: {
    title: 'Sizden ne istiyoruz',
    items: [
      'Kullanıcının gördüğü akışa, bir kullanıcının göreceği şekilde erişim. Örneğin herkese açık bir URL ya da bir test ortamı',
      'Sistemin kısa bir tanımı, dayandığı tedarikçi ya da model, hizmet verdiği pazarlar',
      'İnceleme sırasında ürünle ilgili soruları yanıtlayabilecek bir muhatap',
    ],
    note: 'Kaynak koda, canlı ortamın giriş bilgilerine ya da kişisel verilere ihtiyacımız yok. Akış bir girişin arkasındaysa, kapsam kontrolünde güvenli bir erişim yolu belirleriz. Lütfen giriş bilgilerini iletişim formu üzerinden göndermeyin.',
  },
  limits: {
    title: 'Bu inceleme nedir, ne değildir',
    // Onaylı cümle ui.reviewDisclaimer’dan sonra gösterilir; bu yüzden onu tekrarlamaz.
    text: 'Resmî bir denetim ya da uyum sertifikası değildir. Kuruluşunuzun Yapay Zekâ Yasası’na uyup uymadığını belirlemez. Hukuki değerlendirme için avukatınıza danışın.',
  },
  support: {
    title: 'İsteğe bağlı uygulama desteği',
    text: 'İsterseniz adımları hayata geçirirken ekibinize destek oluruz. Örneğin güncellenen bilgilendirme metnini gözden geçiririz ya da yayın sonrasında akışı yeniden kontrol ederiz. Bu desteğin kapsamı ve fiyatı ayrıca belirlenir.',
  },
  final: {
    title: 'Kapsam kontrolüyle başlayın.',
    text: 'İncelenmesini istediğiniz sistemi anlatın. Size önerdiğimiz kapsamı, rol varsayımlarını ve fiyatı yazarız.',
    cta: 'Kapsam kontrolü talep edin',
  },
};
