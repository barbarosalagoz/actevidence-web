// Derives the connected CSP from the site-wide policy in public/_headers, adding only what the contact
// form and the AI assistant need: the API origin (connect-src) and Cloudflare Turnstile (script-src,
// frame-src). The assistant can be opened on any page, so this becomes the site-wide policy.

export const TURNSTILE_ORIGIN = 'https://challenges.cloudflare.com';

export function parseCsp(policy) {
  return new Map(
    policy
      .split(';')
      .map((d) => d.trim())
      .filter(Boolean)
      .map((d) => {
        const [name, ...values] = d.split(/\s+/);
        return [name, values];
      }),
  );
}

export function serializeCsp(map) {
  return [...map].map(([name, values]) => [name, ...values].join(' ')).join('; ');
}

export function connectedCsp(basePolicy, apiOrigin) {
  const csp = parseCsp(basePolicy);
  const add = (directive, source) => {
    const values = (csp.get(directive) ?? []).filter((v) => v !== "'none'");
    if (!values.includes(source)) values.push(source);
    csp.set(directive, values);
  };
  add('connect-src', apiOrigin);
  add('script-src', TURNSTILE_ORIGIN);
  add('frame-src', TURNSTILE_ORIGIN);
  return serializeCsp(csp);
}

/** Validates the API base and returns its origin. Production builds require https. */
export function apiOrigin(apiBase, production) {
  const url = new URL(apiBase);
  if (production && url.protocol !== 'https:')
    throw new Error(`PUBLIC_ENV__API_BASE must use https in production: ${apiBase}`);
  if (url.pathname !== '/' || url.search || url.hash)
    throw new Error(`PUBLIC_ENV__API_BASE must be an origin only: ${apiBase}`);
  return url.origin;
}
