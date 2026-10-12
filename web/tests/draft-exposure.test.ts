import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { findDraftExposure } from '../scripts/draft-exposure.mjs';

const roots: string[] = [];

async function output(path: string, text: string) {
  const root = await mkdtemp(join(tmpdir(), 'actevidence-draft-guard-'));
  roots.push(root);
  await mkdir(dirname(join(root, path)), { recursive: true });
  await writeFile(join(root, path), text);
  return root;
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

describe('public draft exclusion', () => {
  it.each([
    ['terms/index.html', '<h1>Terms</h1>'],
    ['terms/index.pageContext.json', '{}'],
    ['terms.html', '<h1>Terms</h1>'],
    ['assets/entries/pages_terms.hash.js', 'export default {}'],
    ['assets/routes.js', 'const route = "/terms/";'],
    ['assets/routes.json', '{"pageId":"/pages/terms"}'],
    ['assets/routes-escaped.json', '{"route":"\\/terms\\/"}'],
    ['assets/chunk.js', 'const description = "Draft pending legal review.";'],
    ['assets/chunk.js.map', '{"sourcesContent":["Governing law and jurisdiction"]}'],
    ['unexpected.data', 'Service agreement template reference and order of precedence'],
  ])('rejects a draft artifact or reference in %s', async (path, text) => {
    const root = await output(path, text);
    expect(await findDraftExposure(root)).toEqual([`/${path}: unpublished draft terms artifact, route or text`]);
  });

  it('preserves unrelated legal notices and ordinary uses of the word terms', async () => {
    const root = await output(
      'privacy/index.html',
      '<p>Not a legal opinion, a formal audit or a compliance certificate.</p><p>Agree commercial terms.</p>',
    );
    await writeFile(join(root, 'routes.json'), '{"route":"/terms-extra/"}');
    expect(await findDraftExposure(root)).toEqual([]);
  });
});
