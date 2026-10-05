// Bugün üretilen raporun kurgusal bir yayımı, PDF’in düzeninde (report/src/actevidence_report/render.py,
// etiketler locales/tr.json). Aşağıdaki her ad, kimlik, tarih, özet ve gözlem örnek amacıyla uydurulmuştur.
// Gözlem cümlesi motorun İngilizce üretimidir; rapor Türkçe PDF’te de bu cümleyi olduğu gibi taşır.
import type { Copy } from '..';

export const sampleReport: Copy['sampleReport'] = {
  meta: {
    title: 'Örnek Rapor',
    description:
      'Bugün üretilen Madde 50 bulgu ve kanıt raporunun kurgusal bir yayımı: rapor bilgileri, özetli kanıtıyla tek bir gözlem ve kapsam cümlesi; PDF’in düzeninde.',
  },
  hero: {
    eyebrow: 'Örnek rapor',
    title: 'Rapor böyle görünür.',
    lede: 'Bugün üretilen raporun kurgusal bir yayımı, PDF’in düzeninde: rapor bilgileri, herkese açık tek bir sayfa için gözlem, özetli kanıt ve kapsam cümlesi. Uydurma veriler; gerçek bir müşteri ya da gerçek bir sonuç değildir.',
    banner:
      'Örnek Perakende ile aşağıdaki bütün kimlikler, tarihler, özetler ve gözlem örnek amacıyla kurgulanmıştır. Bu rapor hukuki görüş değildir.',
  },
  labels: {
    bannerLead: 'Kurgusal örnek.',
    toc: 'Rapor bölümleri',
    aboutReview: 'İnceleme hakkında',
    pageFooter: 'ActEvidence · actevidence.tech',
  },
  cover: {
    title: 'Madde 50 Bulgu ve Kanıt Raporu',
    subtitle: 'AB Yapay Zekâ Yasası · Madde 50 şeffaflığı · example-retail.example',
    status: 'Yayımlandı · Sürüm 1',
    dates: 'Oluşturulma: 2026-09-15 · Onay: 2026-09-16 · Yayım: 2026-09-16',
    hash: 'İçerik SHA-256 7c1f3a9e2b84d05f',
  },
  details: {
    title: 'Rapor bilgileri',
    rows: [
      ['İncelenen site', 'https://example-retail.example/'],
      ['Rapor', '6f1d2c3b-4a5e-4f60-9b7c-0d1e2f3a4b5c'],
      ['İnceleme talebi', 'a0b1c2d3-e4f5-4061-8a9b-c0d1e2f3a4b5'],
      ['Sürüm', '1'],
      ['Oluşturulma', '2026-09-15'],
      ['Onay', '2026-09-16 · staff'],
      ['Yayım', '2026-09-16 · staff'],
      ['Motor sürümü', 'actevidence-engine 0.2.0'],
      ['İçerik SHA-256', '7c1f3a9e2b84d05f6e2a1b9c8d7e6f5a4b3c2d1e0f9a8b7c6d5e4f3a2b1c0d9e'],
    ],
    hashNote:
      'Bu özet değeri, bir kişinin okuyup onayladığı içeriği birebir tanımlar. Aynı içerik her zaman aynı değeri verir; içerikteki her değişiklik farklı bir değer üretir.',
  },
  method: {
    title: 'İnceleme nasıl yapıldı',
    text: 'Yalıtılmış bir masaüstü tarayıcı, yukarıda adı geçen sayfayı bir kez yükledi; sohbet aracını kendi düğmesiyle açtı; ilk mesajını, başlığını ve düğme metnini ziyaretçinin göreceği hâliyle kaydetti. ActEvidence ekibinden bir kişi bu kanıtı inceledi, her bulguyu yayımdan önce onayladı. Her bulgu, belirtilen tarihte gözlemleneni kaydeder; başka bir şey değil. Aracın kurallarının tespit ettiği adlar, hiçbir şey saklanmadan önce maskelendi.',
  },
  limitations: {
    title: 'Kapsam ve sınırlar',
    text: 'Educational and technical readiness review of the user-facing flow on the dates stated. Not legal advice, not a formal audit and not a certificate of compliance.',
  },
  findings: {
    title: 'Bulgular',
    heading: 'Bulgu 1 · trn_01',
    rows: [
      ['Yapay zekâ asistanı olması muhtemel', 'Evet'],
      ['İlk mesajda yapay zekâ bilgilendirmesi', 'Yok'],
      ['Ziyaretçi için açık', 'Hayır'],
      ['Güven düzeyi', '10/10'],
      ['Sohbet aracı', 'intercom'],
      [
        'Gözlem',
        "On one desktop load of example-retail.example, the chat assistant's first message was 'Hi, I’m [name] from Example Retail. How can I help?'. No supported disclosure phrase was detected in that message, the widget's header or its launcher.",
      ],
      ['Bilgilendirme ifadesi', '—'],
      ['İlk mesaj (adlar maskelenmiş)', 'Hi, I’m [name] from Example Retail. How can I help?'],
      ['İnceleme', '2026-09-16'],
    ],
  },
  evidence: {
    title: 'Kanıtlar',
    items: [
      'Sinyaller — dosyada, SHA-256 4e8b2c1d9f0a7b6c5d4e3f2a1b0c9d8e7f6a5b4c3d2e1f0a9b8c7d6e5f4a3b2c',
      'Sayfa adresi — dosyada, SHA-256 1a2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f708192a3b4c5d6e7f809',
      'Ekran görüntüsü (maskelenmiş) — dosyada, SHA-256 c0ffee1234567890abcdef1234567890abcdef1234567890abcdef1234567890',
    ],
  },
  cta: {
    title: 'Sayfanız için böyle bir rapor ister misiniz?',
    lead: 'Kapsam kontrolüyle başlayın.',
    // Tutar burada yazılmaz: {price} ve {unit}, src/config/pricing.ts dosyasından gelir.
    price: 'Madde 50 İncelemesi {price} {unit}, KDV hariç.',
    button: 'Kapsam kontrolü talep edin',
  },
};
