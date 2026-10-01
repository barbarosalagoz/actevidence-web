import { describe, expect, it } from 'vitest';
import { launchOfferEnabled, pricing } from '@/config/pricing';
import { en } from '@/i18n/en';
import { routes } from '@/i18n/routes';
import { tr } from '@/i18n/tr';
import {
  APPROVED,
  REVIEW_ROUTES,
  checkPage,
  glossProblems,
  hasOldPrice,
  visibleText,
} from '../scripts/content-rules.mjs';

const page = (lang: 'en' | 'tr', body: string, route = lang === 'tr' ? '/tr/' : '/') => ({
  route,
  html: `<html lang="${lang}"><body><main>${body}</main><footer>${APPROVED[lang].footer}</footer></body></html>`,
});

describe('content rules', () => {
  it('the approved sentences are the ones in the copy, word for word', () => {
    expect(APPROVED.en).toEqual({ footer: en.ui.footer.disclaimer, review: en.ui.reviewDisclaimer });
    expect(APPROVED.tr).toEqual({ footer: tr.ui.footer.disclaimer, review: tr.ui.reviewDisclaimer });
    expect(REVIEW_ROUTES).toEqual(routes.review);
  });

  it('accepts a page with the approved footer', () => {
    expect(checkPage(page('en', '<p>A scoped review of one system.</p>'))).toEqual([]);
    expect(checkPage(page('tr', '<p>Tek bir sistemin kapsamı belli incelemesi.</p>'))).toEqual([]);
  });

  it('requires the footer sentence on every page and the review sentence on the review page', () => {
    expect(checkPage({ route: '/', html: '<html lang="en"><p>Hello</p></html>' })).toEqual([
      `missing the approved footer sentence: "${APPROVED.en.footer}"`,
    ]);
    expect(checkPage(page('en', '<p>Hello</p>', REVIEW_ROUTES.en))).toEqual([
      `missing the approved review sentence: "${APPROVED.en.review}"`,
    ]);
    expect(checkPage(page('tr', `<p>${APPROVED.tr.review}</p>`, REVIEW_ROUTES.tr))).toEqual([]);
    // A reworded disclaimer does not count.
    expect(
      checkPage(page('tr', '<p>Bu bir teknik incelemedir, hukuki görüş değildir.</p>', REVIEW_ROUTES.tr)),
    ).toHaveLength(1);
  });

  it.each([
    'We are certified.',
    'Not certified by anyone.',
    'Become fully compliant in a week.',
    'Full compliance, guaranteed.',
    'We guarantee a result.',
    'A tamper-proof record.',
    'An immutable record.',
    'Only 3 places left.',
  ])('rejects English: %s', (text) => {
    expect(checkPage(page('en', `<p>${text}</p>`)).join('\n')).toMatch(/banned phrase/);
  });

  it.each([
    'Sertifikalı uzmanlar.',
    'SERTİFİKALI UZMANLAR',
    'Tam uyum sağlayın.',
    'Tam uyumlu olun.',
    'Sonuç garantisi vermiyoruz.',
    'Garantili sonuç.',
    'Değiştirilemez kayıt.',
    'Hukuki danışmanlık değildir.',
    'Son 3 yer kaldı.',
    'Kontenjanımız sınırlı.',
  ])('rejects Turkish: %s', (text) => {
    expect(checkPage(page('tr', `<p>${text}</p>`)).join('\n')).toMatch(/banned phrase/);
  });

  it('does not confuse near misses with banned phrases', () => {
    expect(
      checkPage(page('en', '<p>We are not a certification body. We do not issue compliance certificates.</p>')),
    ).toEqual([]);
    expect(checkPage(page('tr', '<p>Uyum sertifikası düzenlemeyiz. Belgelendirme kuruluşu değiliz.</p>'))).toEqual([]);
  });

  it('reads attributes and entities, and ignores scripts and data blocks', () => {
    expect(checkPage(page('en', '<img alt="Guaranteed result">')).join()).toMatch(/guarantee/);
    expect(checkPage(page('en', '<meta name="description" content="Fully compliant">')).join()).toMatch(
      /fully compliant/,
    );
    expect(checkPage(page('tr', '<p>Tam&nbsp;uyum</p>')).join()).toMatch(/tam uyum/);
    expect(checkPage(page('en', '<script type="application/json">{"x":"certified"}</script>'))).toEqual([]);
    expect(visibleText('<p>Madde 50&#x27;nin <b>kapsamı</b></p>')).toBe("Madde 50'nin kapsamı");
    expect(visibleText('a<script>x</script >b<style>y</style\n>c<!-- z --!>d<!-->e<!--->f')).toBe('a b c d e f');
  });

  it('enforces the Turkish house style: no "ve" straight after a comma', () => {
    expect(checkPage(page('tr', '<p>Ürün, tasarım, ve destek ekipleri.</p>'))).toEqual([
      'Turkish style: "ve" straight after a comma',
    ]);
    expect(checkPage(page('tr', '<p>Ürün, tasarım ve destek ekipleri. Veri, verimlilik.</p>'))).toEqual([]);
  });

  it('glosses "uygulayıcı" and "sağlayıcı" once per Turkish page, at their first use', () => {
    expect(
      glossProblems('Uygulayıcı (deployer) ve sağlayıcı (provider). Sonra uygulayıcılar ve sağlayıcılar.'),
    ).toEqual([]);
    expect(glossProblems('Uygulayıcılara (deployer) düşen yükümlülükler.')).toEqual([]);
    expect(glossProblems('Metinde bu roller hiç geçmiyor.')).toEqual([]);
    expect(glossProblems('Uygulayıcı yükümlülükleri. Sonra uygulayıcı (deployer).')).toEqual([
      'the first "uygulayıcı" on the page needs "(deployer)" right after it',
    ]);
    expect(glossProblems('Sağlayıcı (provider) ve yine sağlayıcı (provider).')).toEqual([
      '"(provider)" appears 2 times; only the first "sağlayıcı" takes it',
    ]);
    expect(checkPage(page('tr', '<p>Uygulayıcı rolü.</p>')).join()).toMatch(/needs "\(deployer\)"/);
    // English pages are not checked for Turkish glosses.
    expect(checkPage(page('en', '<p>Deployer (deployer) twice (deployer).</p>'))).toEqual([]);
  });

  it('flags a page whose language does not match its address', () => {
    expect(checkPage(page('en', '<p>Hello</p>', '/tr/fiyatlar/')).join()).toMatch(/disagree/);
  });

  it('catches the old starting price in any spelling, and nothing else', () => {
    for (const text of ['from €490', '€ 490', '490 EUR', '490€', '490 euros'])
      expect(hasOldPrice(text), text).toBe(true);
    for (const text of ['from €990', '€4,900', '€2,500–4,900', '24.900 TL', '€4900', 'sha256:1b0bcac4d490a2']) {
      expect(hasOldPrice(text), text).toBe(false);
    }
    expect(checkPage(page('en', '<p>From €490.</p>')).join()).toMatch(/old starting price/);
  });
});

describe('pricing config', () => {
  it('has the same seven prices in both languages, stored as text', () => {
    const ids = pricing.en.items.map((i) => i.id);
    expect(ids).toEqual([
      'scan',
      'review',
      'additionalSystem',
      'implementation',
      'monitoring',
      'training',
      'whiteLabel',
    ]);
    expect(pricing.tr.items.map((i) => i.id)).toEqual(ids);
    for (const locale of ['en', 'tr'] as const) {
      for (const item of pricing[locale].items) expect(typeof item.price).toBe('string');
      expect(hasOldPrice(JSON.stringify(pricing[locale]))).toBe(false);
    }
  });

  it('the large figure is the amount alone, and the inline price contains it', () => {
    for (const locale of ['en', 'tr'] as const) {
      for (const item of pricing[locale].items) {
        expect(item.price, item.id).toContain(item.amount);
        expect(item.amount, item.id).not.toMatch(/from|başlayan|başına|aylık|per /);
      }
    }
    expect(pricing.tr.items.find((i) => i.id === 'review')).toMatchObject({
      amount: '24.900 TL',
      label: 'başlangıç fiyatı · sistem başına',
    });
    expect(pricing.en.items.find((i) => i.id === 'monitoring')).toMatchObject({
      amount: '€149',
      label: 'from · per month',
    });
  });

  it('prices English in euros and Turkish in lira plus KDV', () => {
    expect(pricing.en.items.find((i) => i.id === 'review')).toMatchObject({ price: 'from €990', unit: 'per system' });
    expect(pricing.tr.items.find((i) => i.id === 'review')?.price).toContain('24.900 TL');
    expect(pricing.en.taxNote).toMatch(/excluding VAT/);
    expect(pricing.tr.taxNote).toMatch(/KDV/);
  });

  it('the launch offer is on, names no deadline and no remaining places', () => {
    expect(launchOfferEnabled).toBe(true);
    expect(pricing.en.launchOffer).toBe('Launch price for our first 10 clients: €690');
    expect(pricing.tr.launchOffer).toBe('İlk 10 müşterimize lansman fiyatı: 19.900 TL + KDV');
  });
});
