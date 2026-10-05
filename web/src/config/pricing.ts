// The only place prices live. Prices are stored as text, exactly as they are shown, so nothing is
// formatted, converted or calculated at build time. English prices are in EUR excluding VAT; Turkish
// prices are in TL plus KDV. scripts/content-rules.mjs fails the build if the old starting price returns.
import type { Locale } from '@/i18n/routes';

/** The launch offer on the Article 50 Review. Set to false to remove it from every page. */
export const launchOfferEnabled = true;

export type PriceId =
  'scan' | 'review' | 'additionalSystem' | 'implementation' | 'monitoring' | 'training' | 'whiteLabel';

export interface PriceItem {
  id: PriceId;
  name: string;
  /** The price as a phrase inside a sentence, for example "from €990" or "24.900 TL’den başlayan". */
  price: string;
  /** The figure alone, shown large in price cards: "€990", "24.900 TL". It never wraps. */
  amount: string;
  /** The small line under the figure in price cards: "from · per system". */
  label?: string;
  /** What the price is for, for example "per system". */
  unit?: string;
  /** One short line of detail. */
  note?: string;
}

export interface Pricing {
  /** Shown once per price list, for example "Prices in EUR, excluding VAT." */
  taxNote: string;
  /** Appended to a single price quoted outside the list. Empty in English: the tax note covers it. */
  taxSuffix: string;
  items: readonly PriceItem[];
  /** Article 50 Review only. No countdown and no remaining-places number, by design. */
  launchOffer: string;
}

export const pricing: Record<Locale, Pricing> = {
  en: {
    taxNote: 'Prices in EUR, excluding VAT.',
    taxSuffix: '',
    items: [
      { id: 'scan', name: 'Free scan', price: 'Free', amount: 'Free' },
      {
        id: 'review',
        name: 'Article 50 Review',
        price: 'from €990',
        amount: '€990',
        label: 'from · per system',
        unit: 'per system',
      },
      { id: 'additionalSystem', name: 'Each additional system', price: '+€390', amount: '+€390' },
      {
        id: 'implementation',
        name: 'Implementation support',
        price: '€2,500–4,900',
        amount: '€2,500–4,900',
        note: 'Fixed quote after the review.',
      },
      {
        id: 'monitoring',
        name: 'Monitoring',
        price: 'from €149',
        amount: '€149',
        label: 'from · per month',
        unit: 'per month',
        note: 'Planned: a repeat review at an agreed interval. No automated alerts yet.',
      },
      { id: 'training', name: 'Team training', price: '€1,500', amount: '€1,500', note: 'Half day, up to 15 people.' },
      {
        id: 'whiteLabel',
        name: 'White label for agencies',
        price: '€390',
        amount: '€390',
        label: 'per report',
        unit: 'per report',
      },
    ],
    launchOffer: 'Launch price for our first 10 clients: €690',
  },
  tr: {
    taxNote: 'Fiyatlar Türk lirasıdır. KDV ayrıca eklenir.',
    taxSuffix: ' + KDV',
    items: [
      { id: 'scan', name: 'Ön tarama', price: 'Ücretsiz', amount: 'Ücretsiz' },
      {
        id: 'review',
        name: 'Madde 50 İncelemesi',
        price: '24.900 TL’den başlayan',
        amount: '24.900 TL',
        label: 'başlangıç fiyatı · sistem başına',
        unit: 'sistem başına',
      },
      { id: 'additionalSystem', name: 'Ek her sistem', price: '+9.900 TL', amount: '+9.900 TL' },
      {
        id: 'implementation',
        name: 'Uygulama desteği',
        price: '60.000–120.000 TL',
        amount: '60.000–120.000 TL',
        note: 'İnceleme sonrası sabit teklif.',
      },
      {
        id: 'monitoring',
        name: 'Sürekli izleme',
        price: '4.900 TL’den başlayan',
        amount: '4.900 TL',
        label: 'başlangıç fiyatı · aylık',
        unit: 'aylık',
        note: 'Planlanıyor: kararlaştırılan aralıkla yeniden inceleme. Otomatik uyarı henüz yok.',
      },
      {
        id: 'training',
        name: 'Ekip eğitimi',
        price: '39.900 TL',
        amount: '39.900 TL',
        note: 'Yarım gün, 15 kişiye kadar.',
      },
      {
        id: 'whiteLabel',
        name: 'Ajanslar için beyaz etiket',
        price: '9.900 TL',
        amount: '9.900 TL',
        label: 'rapor başına',
        unit: 'rapor başına',
      },
    ],
    launchOffer: 'İlk 10 müşterimize lansman fiyatı: 19.900 TL + KDV',
  },
};

export function priceOf(locale: Locale, id: PriceId): PriceItem {
  const item = pricing[locale].items.find((i) => i.id === id);
  if (!item) throw new Error(`pricing: no "${id}" price for "${locale}"`);
  return item;
}
