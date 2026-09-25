import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { checkAssistant, LOADER_BUDGET_BYTES } from '../scripts/assistant-budget.mjs';
import { buildIndex, extractText, included } from '../scripts/chat-index.mjs';

describe('assistant browser code rules', () => {
  it('accepts a small loader that stores nothing', () => {
    const r = checkAssistant({ loader: 'document.querySelectorAll("a");import("/chat/chat.js")', chat: 'fetch(x)' });
    expect(r.problems).toEqual([]);
  });
  it('fails a loader over budget', () => {
    const r = checkAssistant({ loader: 'x'.repeat(LOADER_BUDGET_BYTES + 1), chat: '' });
    expect(r.problems.join()).toContain('budget');
  });
  it.each([
    'localStorage.setItem("a",1)',
    'sessionStorage.x',
    'indexedDB.open("x")',
    'document.cookie="a=b"',
    'caches.open("x")',
  ])('fails on browser storage: %s', (code) => {
    expect(checkAssistant({ loader: code, chat: '' }).problems).not.toEqual([]);
    expect(checkAssistant({ loader: '', chat: code }).problems).not.toEqual([]);
  });
  it('the loader source itself uses no storage API', () => {
    const source = readFileSync(new URL('../src/assistant/loader.ts', import.meta.url), 'utf8').replace(
      /^\s*\/\/.*$/gm,
      '',
    );
    const chat = readFileSync(new URL('../src/assistant/chat.ts', import.meta.url), 'utf8').replace(
      /^\s*\/\/.*$/gm,
      '',
    );
    expect(checkAssistant({ loader: '', chat: source + chat }).problems).toEqual([]);
  });
});

describe('assistant content index', () => {
  const page = (main: string) =>
    `<html><head><title>T</title></head><body><header>Nav</header><main>${main}</main><footer>Legal line</footer></body></html>`;

  it('keeps the main content only, as text with light structure', () => {
    const text = extractText(
      page('<h1>Title &amp; more</h1><p>First <a href="/x/">link</a>.</p><ul><li>One</li><li>Two</li></ul>'),
    );
    expect(text).toBe('## Title & more\nFirst link .\n\n- One\n- Two');
    expect(text).not.toContain('Nav');
    expect(text).not.toContain('Legal line');
  });
  it('drops placeholders, scripts and noscript blocks', () => {
    const text = extractText(
      page(
        '<p>Kept</p><div data-placeholder="Founder photo"><span>Founder photo to be supplied</span></div><noscript>JS needed</noscript>',
      ),
    );
    expect(text).toBe('Kept');
  });
  it('excludes legal drafts and the assistant page itself', () => {
    for (const route of ['/privacy/', '/cookies/', '/terms/', '/legal/', '/assistant/', '/404', '/contact/thanks/']) {
      expect(included(route)).toBe(false);
    }
    expect(included('/sample-report/')).toBe(true);
    expect(included('/assistant/how-it-works/')).toBe(true);
    const index = buildIndex([
      { route: '/privacy/', html: page('<h1>Privacy</h1><p>Draft</p>') },
      { route: '/b/', html: page('<h1>B</h1><p>b</p>') },
      { route: '/a/', html: page('<h1>A</h1><p>a</p>') },
    ]);
    expect(index.documents.map((d) => d.path)).toEqual(['/a/', '/b/']);
    expect(index.documents[0]).toEqual({ path: '/a/', title: 'A', text: '## A\na' });
  });
  it('the committed index matches the site (rebuild with npm run build and commit shared/chat-index.json)', () => {
    const committed = JSON.parse(readFileSync(new URL('../../shared/chat-index.json', import.meta.url), 'utf8')) as {
      documents: { path: string }[];
    };
    expect(committed.documents.length).toBeGreaterThan(5);
    expect(committed.documents.map((d) => d.path)).toContain('/sample-report/');
    expect(committed.documents.map((d) => d.path)).not.toContain('/privacy/');
  });
});
