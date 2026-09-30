// Kurgusal bir rapor. Aşağıdaki bütün adlar, tarihler, gözlemler ve özet değerleri (hash) örnek için uydurulmuştur.
// Kimlikler (AE-F-01, EV-01, A1, S1), özet değerleri ve zaman damgaları İngilizce raporla aynıdır.
import type { Copy } from '..';
import type { Action, EvidenceNote, Finding } from '../en/sample-report';

const findings: Finding[] = [
  {
    id: 'AE-F-01',
    question: 'Kişilere bir yapay zekâ sistemiyle etkileşimde oldukları en geç ilk etkileşim anında bildiriliyor mu?',
    basis: 'Madde 50(1), 50(5)',
    observation:
      'Web’de asistan söze şöyle başlıyor: “Merhaba, ben Örnek Perakende’den Robin. Nasıl yardımcı olabilirim?” İlk mesaj, Robin’in bir yapay zekâ sistemi olduğunu söylemiyor.',
    evidence: ['EV-01', 'EV-02'],
    status: 'missing',
    priority: 'high',
  },
  {
    id: 'AE-F-02',
    question: 'Bilgi açık ve ayırt edilebilir biçimde veriliyor mu?',
    basis: 'Madde 50(5)',
    observation:
      'Sohbet panelinin altındaki “Asistanımız hakkında” bağlantısı, yanıtların yapay zekâ tarafından üretildiğini açıklıyor. Bağlantı küçük ve panelin alt kısmında duruyor. Küçük ekranlarda ancak kaydırınca görünüyor.',
    evidence: ['EV-02'],
    status: 'review',
    priority: 'high',
  },
  {
    id: 'AE-F-03',
    question: 'Bilgi, kullanıcıların asistanla karşılaştığı bütün kanallarda tutarlı mı?',
    basis: 'Madde 50(1), 50(5)',
    observation:
      'Mobil uygulamadaki sohbet bileşeninde ne alttaki bağlantı var ne de yapay zekâya dair başka bir ifade.',
    evidence: ['EV-03'],
    status: 'missing',
    priority: 'high',
  },
  {
    id: 'AE-F-04',
    question: 'Ekip “bağlamdan açıkça anlaşılıyor” istisnasına mı dayanıyor? Bu karar kayda geçirilmiş mi?',
    basis: 'Madde 50(1)',
    observation:
      'Ürün ekibi, robot avatarının asistanın yapay zekâ olduğunu açıkça gösterdiğini varsaymış. Bu varsayım belgelenmemiş. Avatar mobil bileşende de görünmüyor.',
    evidence: ['EV-03', 'EV-05'],
    status: 'review',
    priority: 'medium',
  },
  {
    id: 'AE-F-05',
    question:
      'Sohbet sisteminin sağlayıcısı kim? Üretilen metin için makine tarafından okunabilir hangi işaretleme uygulanıyor?',
    basis: 'Madde 50(2)',
    observation:
      'Örnek Perakende, asistanı üçüncü taraf bir model üzerine kurmuş ve kendi adıyla sunuyor. Madde 50 bakımından sohbet sisteminin sağlayıcısı sayılabilir. İncelenen tedarikçi belgeleri, metin çıktılarının işaretlenmesinden söz etmiyor.',
    evidence: ['EV-05'],
    status: 'review',
    priority: 'medium',
  },
  {
    id: 'AE-F-06',
    question: 'İncelenen akışta duygu tanıma ya da biyometrik kategorilendirme var mı?',
    basis: 'Madde 50(3)',
    observation:
      'Hayır. Asistan yalnızca yazılı metni işliyor, biyometrik veri kullanmıyor. Bu sorunun ele alındığını göstermek için kayda geçirildi.',
    evidence: ['EV-05'],
    status: 'done',
    priority: 'none',
  },
  {
    id: 'AE-F-07',
    question: 'Görüşme bir müşteri temsilcisine devredildiğinde bu değişiklik açıkça belirtiliyor mu?',
    basis: 'İyi uygulama; Madde 50’nin bir gereği değil',
    observation:
      'Evet. Panelde, ayırt edici bir biçimde “Şu anda destek ekibimizden Sam ile görüşüyorsunuz” mesajı gösteriliyor.',
    evidence: ['EV-04'],
    status: 'done',
    priority: 'none',
  },
  {
    id: 'AE-F-08',
    question: 'Neyin, nerede ve ne zamandan beri bildirildiğine dair bir kayıt var mı?',
    basis: 'Yapılanların gösterilebilmesine yardımcı olur',
    observation: 'Evet. Bilgilendirme metnindeki değişiklikler, ürünün değişiklik günlüğünde tarihleriyle izleniyor.',
    evidence: ['EV-05'],
    status: 'done',
    priority: 'none',
  },
];

const evidence: EvidenceNote[] = [
  {
    id: 'EV-01',
    kind: 'Ekran görüntüsü',
    where: 'Web, masaüstü, yardım merkezi → sohbet düğmesi',
    captured: '2026-09-15 10:12 CEST',
    note: 'Sohbet açıldığında, kullanıcı bir şey yazmadan önce asistanın ilk mesajı.',
    sha256: '3f9a1c…e21b',
  },
  {
    id: 'EV-02',
    kind: 'Ekran görüntüsü + yazışma dökümü',
    where: 'Web, 390 px görünüm',
    captured: '2026-09-15 10:20 CEST',
    note: 'Sohbet panelinin tamamı. Alttaki bağlantı ancak kaydırınca görünüyor.',
    sha256: '8b04d2…7c9a',
  },
  {
    id: 'EV-03',
    kind: 'Ekran kaydı',
    where: 'iOS uygulaması 4.12, destek sekmesi',
    captured: '2026-09-15 11:05 CEST',
    note: 'Bileşenin açılıştan ilk yanıta kadarki hâli. Yapay zekâ ifadesi yok, avatar yok.',
    sha256: 'c51e77…04fd',
  },
  {
    id: 'EV-04',
    kind: 'Ekran görüntüsü',
    where: 'Web, masaüstü',
    captured: '2026-09-15 11:30 CEST',
    note: 'Müşteri temsilcisine devir mesajı.',
    sha256: '1d6b90…a3e8',
  },
  {
    id: 'EV-05',
    kind: 'Belge notları',
    where: 'Ürün özeti, tedarikçi belgeleri, değişiklik günlüğü (Örnek Perakende paylaştı)',
    captured: '2026-09-16',
    note: 'Rol, model tedarikçisi, işlenen veriler, bilgilendirme metninin değişiklik geçmişi.',
    sha256: 'yok (notlar)',
  },
];

const actions: Action[] = [
  {
    id: 'A1',
    title: 'İlk mesajda, her kanalda bunun bir yapay zekâ sistemi olduğunu söyleyin',
    detail:
      'Örneğin: “Merhaba, ben Robin. Örnek Perakende’nin yapay zekâ asistanıyım.” Aynı ifadeyi web’de ve uygulamada kullanın.',
    addresses: ['AE-F-01', 'AE-F-03'],
    owner: 'Ürün + Mühendislik',
    priority: 'high',
  },
  {
    id: 'A2',
    title: 'Bu ifadeyi kaydırmadan görünür hâle getirin',
    detail:
      'Sohbet başlığına kısa bir yapay zekâ etiketi ekleyin. “Asistanımız hakkında” bağlantısını ayrıntı için koruyun.',
    addresses: ['AE-F-02'],
    owner: 'UX',
    priority: 'high',
  },
  {
    id: 'A3',
    title: 'Sağlayıcı rolünü ve metin işaretleme yaklaşımını teyit edin',
    detail:
      'Model tedarikçisine, çıktılara makine tarafından okunabilir hangi işaretlemenin uygulandığını sorun. Rol varsayımını hukuk ekibinizle teyit edin.',
    addresses: ['AE-F-05'],
    owner: 'Uyum + Mühendislik',
    priority: 'medium',
  },
  {
    id: 'A4',
    title: '“Açıkça anlaşılıyor” istisnasına ilişkin kararı kayda geçirin',
    detail: 'A1 yayına alındığında, bu istisnaya artık dayanılmadığını tarihiyle not edin.',
    addresses: ['AE-F-04'],
    owner: 'Uyum',
    priority: 'medium',
  },
  {
    id: 'A5',
    title: 'Yayından sonra akışı yeniden kontrol edin',
    detail: 'Web ve uygulama için yeni kanıt toplayın, bu raporu güncelleyin.',
    addresses: ['AE-F-01', 'AE-F-02', 'AE-F-03'],
    owner: 'Ürün',
    priority: 'low',
  },
];

export const sampleReport: Copy['sampleReport'] = {
  meta: {
    title: 'Örnek Rapor',
    description:
      'Kurgusal bir Madde 50 inceleme raporu. Raporun yapısını gösterir: kapsam ve rol varsayımları, incelenen akış, bulgular, kanıt notları, öncelik sırasına göre adımlar.',
  },
  hero: {
    eyebrow: 'Örnek rapor',
    title: 'Madde 50 inceleme raporu böyle görünür.',
    lede: 'Hayalî bir şirket için hazırlanmış, eksiksiz ve kurgusal bir rapor. Raporun yapısını ve bekleyebileceğiniz ayrıntı düzeyini gösterir. Gerçek bir müşteriyi ya da gerçek bir sonucu yansıtmaz.',
    banner:
      'Örnek Perakende, “Robin” ve buradaki bütün tarihler, gözlemler, kanıtlar örnek amacıyla kurgulanmıştır. Bu rapor hukuki görüş değildir.',
  },
  labels: {
    bannerLead: 'Kurgusal örnek.',
    reportTitlePrefix: 'Madde 50 İncelemesi:',
    summary: {
      reportId: 'Rapor No',
      client: 'Müşteri',
      system: 'Sistem',
      channels: 'Kanallar',
      markets: 'Pazarlar',
      reviewed: 'İnceleme tarihi',
      version: 'Sürüm',
    },
    counts: 'Duruma göre bulgular',
    toc: 'Rapor bölümleri',
    inScope: 'Kapsam içi',
    outOfScope: 'Kapsam dışı',
    assumptions: 'Rol varsayımları (teyit edilecek)',
    basis: 'Dayanak',
    evidence: 'Kanıt',
    priority: 'Öncelik',
    evidenceTable: 'Kanıt notları tablosu',
    evidenceColumns: {
      id: 'No',
      kind: 'Tür',
      where: 'Yer',
      captured: 'Kayıt zamanı',
      note: 'Not',
      sha256: 'SHA-256',
    },
    addresses: 'İlgili bulgular:',
    owner: 'Sorumlu:',
    aboutReview: 'İnceleme hakkında',
  },
  priority: { high: 'Yüksek', medium: 'Orta', low: 'Düşük', none: 'Yok' },
  header: {
    reportId: 'AE-SAMPLE-0001',
    client: 'Örnek Perakende (kurgusal)',
    system: 'Yardım merkezi sohbet asistanı “Robin”',
    channels: 'Web (masaüstü, 390 px mobil görünüm), iOS uygulaması 4.12',
    markets: 'AB',
    reviewed: '15–16 Eylül 2026 (kurgusal)',
    version: 'v1.0',
  },
  scope: {
    title: 'Kapsam ve rol varsayımları',
    inScope: [
      'Sohbet asistanı: sohbet düğmesinden ilk yanıta kadar olan akış ve görüşmenin bir müşteri temsilcisine devri',
      'Web yardım merkezi ve iOS uygulamasının destek sekmesi',
    ],
    outOfScope: [
      'E-posta desteği, pazarlama sayfaları, yapay zekâyla üretilmiş ürün görselleri',
      'Temsilcilerin kullandığı arka ofis araçları',
    ],
    assumptions: [
      'Örnek Perakende, asistanı uygulayıcı (deployer) olarak müşterilerinin kullanımına sunuyor.',
      'Örnek Perakende, asistanı üçüncü taraf bir model üzerine kurdu ve kendi adıyla sunuyor. Bu nedenle sohbet sisteminin sağlayıcısı (provider) da olabilir. Hukuk ekibiyle teyit edilecek.',
      'Asistan, AB’deki gerçek kişilerle doğrudan etkileşime giriyor.',
    ],
  },
  flow: {
    title: 'Kullanıcının gördüğü akış',
    steps: [
      { id: 'S1', text: 'Kullanıcı yardım merkezini açar ve “Bizimle sohbet edin” seçeneğine tıklar.' },
      { id: 'S2', text: 'Sohbet paneli açılır, asistan ilk mesajını gönderir.' },
      { id: 'S3', text: 'Kullanıcı geciken bir siparişi sorar, asistan yanıt verir.' },
      { id: 'S4', text: 'Kullanıcı bir insanla görüşmek ister. Görüşme bir müşteri temsilcisine devredilir.' },
      { id: 'S5', text: 'Aynı adımlar iOS uygulamasının destek sekmesinde tekrarlanır.' },
    ],
  },
  findings: { title: 'Bulgular', items: findings },
  evidence: { title: 'Kanıt notları', items: evidence },
  actions: { title: 'Öncelik sırasına göre adımlar', items: actions },
  call: {
    title: 'Değerlendirme görüşmesi',
    text: 'Ürün, UX, mühendislik ve uyum ekipleriyle 45 dakikalık bir görüşme. Bulguların üzerinden birlikte geçilir, A1–A5 için sorumlular belirlenir. Hukuk ekibine sorulacak açık sorular listelenir.',
  },
  limits: {
    title: 'Sınırlar',
    text: 'Bu rapor, kullanıcının gördüğü akışa ilişkin gözlemleri belirtilen tarihler ve kanallar için kayda geçirir. Eğitim amaçlı bir teknik hazırlık incelemesidir. Hukuki görüş, resmî denetim ya da uyum sertifikası değildir.',
  },
  cta: {
    title: 'Sisteminiz için böyle bir rapor ister misiniz?',
    lead: 'Kapsam kontrolüyle başlayın.',
    // Tutar burada yazılmaz: {price} ve {unit} src/config/pricing.ts dosyasından gelir.
    price: 'Madde 50 İncelemesi {unit} {price} fiyatlarla sunulur. Fiyatlara KDV eklenir.',
    button: 'Kapsam kontrolü talep edin',
  },
};
