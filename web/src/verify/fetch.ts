// Network access for the verify page: plain GETs, no credentials, no referrer, no cache, no storage.
import type { Deps, Fetched } from './checks';

const init: RequestInit = { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' };

export const browserDeps: Deps = {
  async get(url): Promise<Fetched> {
    try {
      const res = await fetch(url, { ...init, headers: { accept: 'application/json, application/hal+json' } });
      const body: unknown = res.headers.get('content-type')?.includes('json') ? await res.json() : null;
      return { status: res.status, body };
    } catch {
      return 'unreachable';
    }
  },
  async getText(url) {
    try {
      const res = await fetch(url, init);
      return { status: res.status, text: await res.text() };
    } catch {
      return 'unreachable';
    }
  },
};
