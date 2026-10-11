import type { Copy } from '..';

export const ui: Copy['ui'] = {
  dateLocale: 'tr-TR',
  ogLocale: 'tr_TR',
  ogImageAlt: 'ActEvidence: Ekibinize uygulamalı yapay zekâ yetkinliği kazandırın.',
  tagline: 'Uygulamalı Yapay Zekâ Eğitimi, Sorumlu Kullanım ve Kanıta Dayalı Öğrenme.',
  skipLink: 'İçeriğe geç',
  homeLabel: 'ActEvidence ana sayfa',
  nav: {
    main: 'Ana menü',
    mobile: 'Ana menü (mobil)',
    footer: 'Alt menü',
    menu: 'Menü',
    review: 'Madde 50 İncelemesi',
    pricing: 'Fiyatlar',
    training: 'Kurumsal Eğitim',
    partnerships: 'İş Birlikleri',
    sampleReport: 'Örnek Rapor',
    resources: 'Kaynaklar',
    about: 'Hakkımızda',
    contact: 'İletişim',
    cta: 'Görüşelim',
  },
  languageSwitch: { label: 'English', lang: 'en' },
  footer: {
    intro:
      'Türkçe ve İngilizce uygulamalı yapay zekâ eğitimi ve sorumlu kullanım. Madde 50 teknik hazırlık incelemesi, ayrı ve kapsamı belirli bir hizmettir.',
    // Onaylı metin. scripts/content-rules.mjs bu cümleyi her Türkçe sayfada birebir arar.
    disclaimer: 'Hukuki görüş, resmî denetim ya da uyum sertifikası değildir.',
    services: 'Hizmetler',
    legal: 'Yasal',
    contact: 'İletişim',
    privacy: 'Gizlilik bildirimi',
    cookies: 'Çerezler',
    imprint: 'Künye',
    brandOf: 'ActEvidence, Blockforge Akademi Eğitim Ltd. Şti.’nin bir markasıdır.',
    notAffiliated: 'ActEvidence’in Avrupa Komisyonu ile bir bağı yoktur.',
  },
  // Onaylı metin. scripts/content-rules.mjs bu cümleyi inceleme sayfasında birebir arar.
  reviewDisclaimer: 'Bu bir teknik hazırlık incelemesidir, hukuki görüş değildir.',
  legal: {
    eyebrow: 'Yasal',
    draftEyebrow: 'Yasal · Taslak',
    updated: 'Son güncelleme:',
    draftUpdated: 'Taslağın son düzenlenmesi:',
  },
  status: { missing: 'Eksik', review: 'İncelenmeli', done: 'Tamam' },
  illustrative: 'Temsili örnek',
  fictional: 'Kurgusal örnek',
  sources: {
    title: 'Resmî kaynaklar',
    updated: 'sayfa güncellemesi:',
    accessed: 'erişim:',
  },
  orEmail: 'Ya da e-posta gönderin:',
  contactLabel: 'İletişim:',
};
