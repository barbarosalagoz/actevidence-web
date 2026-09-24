// Fails a production build (DEPLOY_ENV=production) if placeholder markers remain outside allowed routes.
// Local and preview builds only warn.
import { readdir, readFile } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fileToRoute, scanPlaceholders } from './placeholder-scan.mjs';

async function htmlFiles(dir) {
  const entries = await readdir(dir, { withFileTypes: true, recursive: true });
  return entries.filter((e) => e.isFile() && e.name.endsWith('.html')).map((e) => join(e.parentPath, e.name));
}

/** @param {{ allowedPrefixes: string[] }} options @returns {import('astro').AstroIntegration} */
export default function placeholderGuard({ allowedPrefixes }) {
  return {
    name: 'actevidence:placeholder-guard',
    hooks: {
      'astro:build:done': async ({ dir, logger }) => {
        const root = fileURLToPath(dir);
        const pages = await Promise.all(
          (await htmlFiles(root)).map(async (file) => ({
            route: fileToRoute(relative(root, file)),
            html: await readFile(file, 'utf8'),
          })),
        );
        const { blocking, allowed } = scanPlaceholders(pages, allowedPrefixes);
        if (allowed.length) logger.info(`${allowed.length} placeholder(s) on legal draft pages (allowed).`);
        if (!blocking.length) return;

        const list = blocking.map((p) => `  ${p.route}  ${p.label}`).join('\n');
        const production = process.env.DEPLOY_ENV === 'production';
        const message = `${blocking.length} placeholder(s) outside legal pages:\n${list}`;
        if (production) throw new Error(`Production build blocked. ${message}`);
        logger.warn(`${message}\nA production build (DEPLOY_ENV=production) will fail until these are resolved.`);
      },
    },
  };
}
