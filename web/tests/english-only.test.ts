import { describe, expect, it } from 'vitest';
import { checkPages, checkText, stripLegalEntity } from '../scripts/english-only.mjs';

const legalLine =
  '<span data-legal-entity="">Blockforge Akademi Eğitim Ltd. Şti., Kızılırmak Mah. 1443 Cad. No: 25B İç Kapı No: 8, Çankaya, Ankara, Türkiye</span>';

describe('English-only check', () => {
  it('allows the legal-entity line on any page', () => {
    expect(checkPages([{ route: '/', html: `<footer><p>${legalLine}</p></footer>` }])).toEqual([]);
    expect(stripLegalEntity(legalLine)).toBe('');
  });
  it('fails on Turkish letters outside the legal-entity line', () => {
    const problems = checkPages([{ route: '/team-training/', html: '<p>Eğitim programı</p>' }]);
    expect(problems.join()).toContain('Turkish letters');
  });
  it('fails on Turkish words without Turkish-only letters', () => {
    expect(checkPages([{ route: '/', html: '<p>Bilgi için bize yazın</p>' }]).join()).toContain('Turkish word');
  });
  it('checks attribute text such as meta descriptions', () => {
    expect(checkPages([{ route: '/', html: '<meta name="description" content="Kişisel veriler">' }])).not.toEqual([]);
  });
  it('fails on Turkish-market references outside the privacy and legal notices', () => {
    const html = '<p>Delivered in English or Turkish.</p>';
    expect(checkPages([{ route: '/team-training/', html }]).join()).toContain('reference to "Turkish"');
    expect(checkPages([{ route: '/', html: '<p>For Türkiye and the EU</p>' }])).not.toEqual([]);
  });
  it('allows Türkiye and KVKK references in the privacy and legal notices', () => {
    const html = '<p>Remote access from Türkiye. Turkish Law No. 6698 (KVKK).</p>';
    expect(checkPages([{ route: '/privacy/', html }])).toEqual([]);
    expect(checkPages([{ route: '/legal/', html }])).toEqual([]);
  });
  it('fails on a Turkish locale', () => {
    expect(checkPages([{ route: '/', html: '<link rel="alternate" hreflang="tr" href="/tr/">' }])).not.toEqual([]);
  });
  it('does not flag English that merely resembles Turkish', () => {
    const html = '<p>We’ve built a tool for teams. Names like Alagöz or Ça ira are fine; so is “bilingual”.</p>';
    expect(checkPages([{ route: '/', html }])).toEqual([]);
  });
  it('checks the assistant content index with no allowances', () => {
    expect(checkText('index', 'Article 50 applies from 2 August 2026.')).toEqual([]);
    expect(checkText('index', 'Blockforge Akademi Eğitim Ltd. Şti.')).not.toEqual([]);
    expect(checkText('index', 'Workshops in Türkiye')).not.toEqual([]);
  });
});
