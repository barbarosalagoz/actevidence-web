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
  // Uygulamanın ve 5 Ekim 2026 denetiminin desteklediği kapsam (docs/actevidence-capability-audit-2026-10-05.md).
  // Üç tür kontrol ayrı tutulur: otomatik, bir kişinin değerlendirmesi, müşterinin beyanı.
  covers: {
    title: 'İnceleme bugün neleri kontrol ediyor',
    intro:
      'Raporda ayrı tutulan üç tür kontrol: aracımızın kaydettikleri, bir kişinin kanıttan değerlendirdikleri ve sizin beyan ettikleriniz. Madde atıfları, nitelikli bir avukatın incelemesi için taslak eşlemelerdir; hukuki sonuç değildir.',
    groups: [
      {
        title: 'Otomatik kontrol, ardından insan incelemesi',
        items: [
          'Web sitesindeki sohbet asistanının ilk mesajında yapay zekâ bilgilendirmesi. Herkese açık web sitenizin bir sayfasını yalıtılmış bir masaüstü tarayıcıda açarız, sohbet aracını kendi düğmesiyle başlatırız. İlk görünen mesajın, aracın başlığının ya da düğmesinin ziyaretçiye bir yapay zekâ ile konuştuğunu söyleyip söylemediğini kaydederiz: İngilizce, Felemenkçe, Fransızca, İsveççe ya da Almanca olarak. Madde 50(1) ile birlikte Madde 50(5), zamanlama unsuru.',
          'Kontrol edebileceğiniz kanıt: sohbet aracına kırpılmış, içindeki her görselin ve personel adının karartıldığı bir ekran görüntüsü, gösterildiği hâliyle metinler, sayfa adresi ve her öğenin SHA-256 özeti.',
          'Hiçbir şey raporlanmadan önce bir kişi karar verir. Her gözlem bir inceleme kuyruğunda bekler; rapor yalnızca ekibimizden bir kişinin onayladığı gözlemlerden oluşturulur, ardından özetiyle onaylanır, yazılı bir onay cümlesiyle Türkçe ve İngilizce olarak yayımlanır. İnceleyen kişi ActEvidence ekibinin bir üyesidir; kim olduğu ve geçmişi Hakkımızda sayfasındadır.',
        ],
      },
      {
        title: 'Bir kişinin kanıttan değerlendirdikleri',
        items: [
          'Bilgilendirmenin açık ve ayırt edilebilir olup olmadığı ile nasıl yerleştirildiği; maskelenmiş masaüstü ekran görüntüsünden ve kaydedilen metinlerden (Madde 50(5)). Kontrast, yazı boyutu ve ekran okuyucu erişimi ölçülmez.',
          'İncelenen sistem için sağlayıcı ya da uygulayıcı rolünüz; nitelikli bir avukatla teyit edilmek üzere varsayım olarak yazıya dökülür. İnceleme rolü belirlemez.',
        ],
      },
      {
        title: 'Sizin beyan ettiğiniz, bizim doğrulamadığımız konular',
        items: [
          'Duygu tanıma ya da biyometrik sınıflandırma kullanıp kullanmadığınız (Madde 50(3)). Beyanınızı bir soru formu kaydeder. Ne soru formu ne de web sitesi taraması böyle bir özelliğin bulunmadığını gösterir.',
          'Deepfake içerik ya da kamu yararını ilgilendiren konularda kamuoyunu bilgilendirmek için yapay zekâ ile üretilmiş ya da değiştirilmiş metin yayımlayıp yayımlamadığınız (Madde 50(4)). Böyle bir içerik beyan ettiğinizde, onun için gösterdiğiniz bilgilendirmeyi kontrol ederiz. Bu fıkranın istisnaları vardır; örneğin insan incelemesinden ya da editoryal denetimden geçmiş içerik. Hangisine dayandığınızı kaydederiz, istisnanın uygulanıp uygulanmadığına karar vermeyiz. Bu, tüm yapay zekâ içerikleri için genel bir etiketleme zorunluluğu değildir.',
        ],
      },
    ],
    notCovered: {
      title: 'Bugün kapsam dışı',
      items: [
        'Mobil web görünümleri ve yerel (native) uygulamalar. Masaüstü tarayıcı sonucu, mobil ya da uygulama sonucu değildir.',
        'İncelenen sayfanın dışındaki sayfalar, giriş gerektiren alanlar, çok adımlı akışlar, sesli asistanlar ve telefon hatları.',
        'Geç yüklenen, kaydırmayla ya da çerez onayından sonra açılan sohbet araçları. Araç görmediğimizde rapor o yüklemede görülmediğini söyler, asistan olmadığını değil.',
        'Türkçe ya da yukarıdaki beş dilin dışındaki bilgilendirmeler. Kanıtı okuyan bir kişi bunları yine de not edebilir.',
        'Ziyaretçi yazdıktan sonra asistanın söyledikleri. Bir sohbete hiçbir zaman yazmayız.',
        'Yapay zekâ ile üretilmiş ses, görsel, video ya da metnin makine tarafından okunabilir işaretlenmesi (Madde 50(2)).',
      ],
    },
    planned: {
      title: 'Planlanan, bugün sunulmuyor',
      items: [
        'Otomatik kontrolde Türkçe bilgilendirme ifadeleri.',
        'Otomatik kontrolde mobil web görünümü.',
        'Görsel üst verisindeki yapay zekâ işaretinin okunması. Bu, bir dosyada işaretin bulunduğunu gösterir; sesi, videoyu ya da metni, Madde 50(2)’de tarif edilen dayanıklılığı ve birlikte çalışabilirliği kapsamaz.',
      ],
    },
  },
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
