// Madde 50 İncelemesi'nin bugünkü hâli, uygulamanın desteklediği kadarıyla (docs/actevidence-capability-audit-2026-10-05.md):
// tek bir herkese açık sayfa, masaüstü tarayıcı, tanınan bir sohbet aracı, beş bilgilendirme dili, yayından önce insan incelemesi.
import type { Copy } from '..';

export const review: Copy['review'] = {
  meta: {
    title: 'Madde 50 İncelemesi',
    // {Unit} ve {price}, src/config/pricing.ts dosyasından doldurulur (pages/article-50-review/description.ts).
    description:
      'Web sitenizin herkese açık bir sayfasındaki sohbet asistanı için kapsamı belirli Madde 50 şeffaflık incelemesi: yalıtılmış bir masaüstü tarayıcı gösterileni kaydeder, ekibimizden bir kişi kanıtı yayından önce inceler. {Unit} {price} fiyatlarla, KDV hariç. Hukuki görüş değildir.',
  },
  hero: {
    eyebrow: 'Madde 50 İncelemesi',
    title: 'Herkese açık tek bir web sayfasındaki sohbet asistanı için kapsamı belirli bir inceleme.',
    lede: 'Aracımız herkese açık web sitenizin bir sayfasını yalıtılmış bir masaüstü tarayıcıda açar, sohbet aracını başlatır ve ilk mesajın yapay zekâ olduğunu söyleyip söylemediğini kaydeder. Ekibimizden bir kişi bu kanıtı, hiçbir şey yayımlanmadan önce inceler. Gözlemi, özetli kanıtı ve Türkçe ile İngilizce raporu alırsınız.',
    cta: 'Kapsam kontrolü talep edin',
    sampleCta: 'Örnek raporu görün',
  },
  // Tutarlar src/config/pricing.ts dosyasındadır; burada yalnızca çevresindeki sözler yer alır.
  price: {
    label: 'Fiyat',
    note: 'Kapsam teyidine bağlıdır. Kapsam kontrolünde sayfayı, sohbet aracını ve nihai fiyatı netleştiririz.',
    allPrices: 'Tüm fiyatlar',
  },
  examples: {
    title: 'İncelenen tek bir sayfa neye benzeyebilir',
    note: 'Temsili örnekler',
    items: [
      'Herkese açık ana sayfanızdaki sohbet asistanı',
      'Adını verdiğiniz bir yardım merkezi ya da ürün sayfasındaki sohbet asistanı, masaüstü web’de',
      'Aracımızın tanıdığı bir tedarikçinin sohbet aracı: Intercom, Tidio, Zendesk, Crisp, Tawk.to, Drift, LiveChat, HubSpot, Gorgias, Freshchat, Userlike ya da Trengo',
      'İngilizce, Felemenkçe, Fransızca, İsveççe, Almanca ya da Türkçe bir ilk mesaj',
    ],
  },
  deliverablesTitle: 'Neler teslim ediyoruz',
  // Ana sayfada da gösterilir. Bunlar, bugün yayımlanan raporun bölümleridir.
  deliverables: [
    {
      title: 'Rapor bilgileri',
      text: 'İncelenen sayfa, rapor ve inceleme talebi kimlikleri, sürüm, oluşturulma, onay ve yayım tarihleri, motor sürümü ve içerik özeti.',
    },
    {
      title: 'Gözlem',
      text: 'Yapay zekâ asistanı olmasının muhtemel olup olmadığı ve nedeni; ilk mesajın, başlığın ya da düğmenin yapay zekâ bilgilendirmesi içerip içermediği; görüldüyse bilgilendirme ifadesi; tespit edilen adları maskelenmiş ilk mesaj.',
    },
    {
      title: 'Özetli kanıt',
      text: 'Sohbet aracına kırpılmış, görselleri ve tespit edilen adları karartılmış bir ekran görüntüsü, sayfa adresi ve kaydedilen sinyaller; her biri SHA-256 özetiyle.',
    },
    {
      title: 'Yayından önce insan incelemesi',
      text: 'Ekibimizden bir kişi her gözlemi onaylar ya da reddeder. Rapor yalnızca onaylananlardan oluşturulur, içerik özetiyle onaylanır, yazılı bir onay cümlesiyle yayımlanır.',
    },
    {
      title: 'Türkçe ve İngilizce PDF',
      text: 'Aynı içerik iki dilde; her sayfada içerik özeti, sabit kapsam ve sınırlar cümlesi.',
    },
  ],
  // Uygulamanın ve 5 Ekim 2026 denetiminin desteklediği kapsam. İki tür kontrol ayrı tutulur:
  // aracın kaydettikleri ve bir kişinin kararı. Beyan, rol ya da belge alınmaz.
  covers: {
    title: 'İnceleme bugün neleri kontrol ediyor',
    intro:
      'Ayrı tutulan iki tür kontrol: aracımızın kaydettikleri ve ekibimizden bir kişinin karar verdikleri. Otomatik kontrol actevidence-engine 0.2.0 ile çalışır. Madde atıfları, nitelikli bir avukatın incelemesi için taslak eşlemelerdir; hukuki sonuç değildir.',
    groups: [
      {
        title: 'Otomatik kontrol',
        items: [
          'Web sitesindeki sohbet asistanının ilk mesajında yapay zekâ bilgilendirmesi. Araç, herkese açık bir sayfayı yalıtılmış bir masaüstü tarayıcıda bir kez açar, tanıdığı bir sohbet aracını kendi düğmesiyle başlatır. İlk görünen mesajın, aracın başlığının ya da düğmesinin ziyaretçiye bir yapay zekâ ile konuştuğunu söyleyip söylemediğini İngilizce, Felemenkçe, Fransızca, İsveççe, Almanca ve Türkçe ifade listeleriyle kaydeder. Bu ifadelerden hiçbiri bulunmadığında gözlem, desteklenen bir bilgilendirme ifadesinin tespit edilmediğini söyler; bilgilendirme yapılmadığını söylemez. Madde 50(1) ile birlikte Madde 50(5), zamanlama unsuru.',
          'Kontrol edebileceğiniz kanıt: sohbet aracına kırpılmış, içindeki her görselin karartıldığı bir ekran görüntüsü, gösterildiği hâliyle metinler, sayfa adresi ve her öğenin SHA-256 özeti.',
          'Adlar: aracın kurallarının ilk mesajda, başlıkta ya da düğmede tespit ettiği bir ad, saklanan metinde [name] ile değiştirilir, ekran görüntüsünde karartılır. Selamlama kişisel göründüğünde ama kurallar addan emin olmadığında, şüpheli sözcük yine de maskelenir, ilk mesajın ve başlığın tamamı ekran görüntüsünde karartılır; inceleyen kişi bu durumu ilk sırada görür. Tanıtım ifadesi olmayan bir ad tespit edilmez.',
        ],
      },
      {
        title: 'Yayından önce insan incelemesi',
        items: [
          'Ekibimizden bir kişi kanıtı okur; her gözlemi onaylar, reddeder ya da geri gönderir. Onay olmadan hiçbir şey yayımlanmaz; yayımlanan içerik özetiyle kilitlenir.',
          'İnceleyen kişi ActEvidence ekibinin bir üyesidir; kim olduğu ve geçmişi Hakkımızda sayfasındadır. İnceleme, açıklık ya da erişilebilirlik için ayrı bir değerlendirme kaydetmez.',
        ],
      },
    ],
    notCovered: {
      title: 'Bugün kapsam dışı',
      items: [
        'Mobil web görünümleri ve yerel (native) uygulamalar. Masaüstü tarayıcı sonucu, mobil ya da uygulama sonucu değildir.',
        'İncelenen sayfanın dışındaki sayfalar, giriş gerektiren alanlar, çok adımlı akışlar, sesli asistanlar ve telefon hatları.',
        'Geç yüklenen, kaydırmayla ya da çerez onayından sonra açılan sohbet araçları ile aracın tanımadığı tedarikçilerin araçları. Araç bir sohbet aracı görmediğinde rapor o yüklemede görülmediğini söyler, asistan olmadığını değil.',
        'Yukarıdaki altı dilin dışındaki bilgilendirmeler. Başka bir dil beyan eden sayfa ya da başka bir alfabedeki selamlama, değerlendirilmedi olarak kaydedilir; inceleyen kişi okur.',
        'Ziyaretçi yazdıktan sonra asistanın söyledikleri. Araç bir sohbete hiçbir zaman yazmaz.',
        'Sağlayıcı (provider) ya da uygulayıcı (deployer) rolleri, müşteri beyanları ve belgeler. Rapor bunların hiçbirini kaydetmez.',
        'Duygu tanıma ve biyometrik sınıflandırma (Madde 50(3)).',
        'Madde 50(4) kapsamındaki deepfake bilgilendirmesi ile aynı fıkradaki ayrı yükümlülük olan, kamu yararını ilgilendiren konularda kamuoyunu bilgilendirmek için yayımlanan yapay zekâ ile üretilmiş ya da değiştirilmiş metnin bilgilendirmesi. Bu ikincisinin istisnası, insan incelemesinden ya da editoryal denetimden geçmiş, yayımından bir gerçek ya da tüzel kişinin editoryal sorumluluk taşıdığı metinleri kapsar.',
        'Yapay zekâ ile üretilmiş ses, görsel, video ya da metnin makine tarafından okunabilir işaretlenmesi (Madde 50(2)).',
      ],
    },
    planned: {
      title: 'Planlanan ve önerilen, bugün sunulmuyor',
      items: [
        'Yol haritasında: görsel üst verisindeki yapay zekâ işaretinin okunması. Bu, bir dosyada işaretin bulunduğunu gösterir; sesi, videoyu ya da metni, Madde 50(2)’de tarif edilen dayanıklılığı ve birlikte çalışabilirliği kapsamaz.',
        '5 Ekim 2026 denetiminin önerdiği, henüz takvime alınmamış: otomatik kontrolde mobil web görünümü.',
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
        text: 'Sohbet asistanının bulunduğu herkese açık sayfayı belirtirsiniz. Sayfayı, aracı ve fiyatı yazılı olarak teyit ederiz.',
      },
      {
        title: 'Tarama',
        text: 'Aracımız sayfayı yalıtılmış bir masaüstü tarayıcıda bir kez açar, sohbet aracını başlatır; ilk mesajı, başlığı ve düğmeyi maskelenmiş bir ekran görüntüsüyle kaydeder.',
      },
      {
        title: 'İnceleme',
        text: 'Ekibimizden bir kişi kanıtı okur, gözlemi onaylar ya da reddeder.',
      },
      {
        title: 'Yayım',
        text: 'Rapor onaylanan gözlemlerden oluşturulur, özetiyle onaylanır ve yayımlanır. PDF’i Türkçe ve İngilizce alırsınız.',
      },
    ],
  },
  needs: {
    title: 'Sizden ne istiyoruz',
    items: [
      'Sohbet asistanının bulunduğu sayfanın herkese açık adresi',
      'Biliyorsanız sohbet aracının tedarikçisi',
      'Rapor ve inceleme sırasındaki sorular için bir e-posta adresi',
    ],
    note: 'Kaynak koda, giriş bilgilerine ya da kişisel verilere ihtiyacımız yok. Girişin arkasındaki bir sayfa bugün incelenemez. Lütfen giriş bilgilerini iletişim formu üzerinden göndermeyin.',
  },
  limits: {
    title: 'Bu inceleme nedir, ne değildir',
    // Onaylı cümle ui.reviewDisclaimer’dan sonra gösterilir; bu yüzden onu tekrarlamaz.
    text: 'Masaüstü tarayıcıda herkese açık tek bir sayfayı inceler, başka bir şeyi değil. Resmî bir denetim ya da uyum sertifikası değildir. Kuruluşunuzun Yapay Zekâ Yasası’na uyup uymadığını belirlemez. Hukuki değerlendirme için avukatınıza danışın.',
  },
  support: {
    title: 'İsteğe bağlı yeniden kontrol',
    text: 'İsterseniz ilk mesajı değiştirdikten sonra aynı sayfayı yeniden inceleriz. Bunun kapsamı ve fiyatı ayrıca belirlenir.',
  },
  final: {
    title: 'Kapsam kontrolüyle başlayın.',
    text: 'İncelenmesini istediğiniz sayfayı belirtin. Size önerdiğimiz kapsamı ve fiyatı yazarız.',
    cta: 'Kapsam kontrolü talep edin',
  },
};
