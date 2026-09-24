# Deploying actevidence.tech

This guide takes the site from this repository to `https://actevidence.tech` on Cloudflare Workers. It covers moving DNS from Hostinger to Cloudflare, routing `hello@actevidence.tech` to your inbox, and turning on the lead form.

Dashboard labels change from time to time. If a menu name differs slightly, look for the nearest equivalent.

## 0. Before you start

- A Cloudflare account (the Free plan is enough).
- Access to Hostinger hPanel for `actevidence.tech`.
- Locally: `npm ci`, then `npx wrangler login`.
- **A production build must pass**, and it fails while placeholders remain outside the legal pages. Right now it fails on one, the founder photo on `/about/`. Run `npm run build:production` to see the current list.

## 1. Record the current DNS first (do not skip)

Moving nameservers replaces Hostinger's DNS with Cloudflare's. Anything not copied across stops working, **email included**.

1. In **Hostinger hPanel → Domains → actevidence.tech → DNS / Nameservers → DNS records**, screenshot or export every record.
2. Check from a terminal as well:

   ```sh
   dig +short NS actevidence.tech
   dig +short MX actevidence.tech
   dig +short TXT actevidence.tech
   dig +short TXT _dmarc.actevidence.tech
   dig +short CNAME www.actevidence.tech
   ```

3. **MX records decide the email plan:**
   - **No MX records, or only Hostinger defaults you do not use:** continue. Step 3 sets up Cloudflare Email Routing.
   - **MX records pointing at a mailbox you use** (for example Hostinger Email, Google Workspace or Zoho): Cloudflare Email Routing needs its own MX records and cannot share the apex domain with another mail provider. Either keep that provider and skip Email Routing (lead delivery then needs a different sending setup), or migrate the mailbox first. Do not enable Email Routing until this is decided.
4. If **DNSSEC** is enabled at Hostinger, disable it before changing nameservers. You can re-enable it with Cloudflare in step 2.6.

## 2. Move DNS to Cloudflare

1. Cloudflare dashboard → **Add a domain** → `actevidence.tech` → Free plan.
2. Cloudflare imports the records it can find. **Compare them with step 1** and add anything missing, especially MX, TXT (SPF, DKIM, DMARC) and verification records.
3. Cloudflare shows two nameservers, for example `xxx.ns.cloudflare.com`.
4. Hostinger hPanel → **Domains → actevidence.tech → DNS / Nameservers → Change nameservers** → choose custom nameservers → enter the two Cloudflare nameservers → save.
5. Wait for Cloudflare to mark the zone **Active**, which can take up to 24 hours. Cloudflare emails you when it happens. Check with `dig +short NS actevidence.tech`.
6. Optional: Cloudflare → **DNS → Settings → DNSSEC → Enable**, then add the DS record Cloudflare shows at Hostinger (hPanel → DNSSEC).
7. **SSL/TLS → Overview:** set the mode to **Full (strict)**. Workers custom domains get certificates automatically.

## 3. Email: route hello@actevidence.tech to your inbox

The site's contact address is `hello@actevidence.tech` (`src/config/site.ts`).

1. Cloudflare → actevidence.tech → **Email → Email Routing → Get started / Enable**. Cloudflare adds its MX records and an SPF TXT record. Accept, and remove any conflicting MX records (see step 1.3).
2. **Destination addresses → Add destination address:** enter your personal inbox, then open the verification email and confirm.
3. **Routing rules → Create address:** custom address `hello` → action **Send to an email** → your verified inbox → save.
4. Test: send a message to `hello@actevidence.tech` from another account and confirm it arrives.

Email Routing only receives and forwards. To _reply_ as `hello@actevidence.tech`, you need an outbound provider configured in your mail client ("send mail as"). That is outside this repository.

## 4. Lead form secrets

The form stays in **not configured** mode until every value below is set. In that mode it validates input, tells the visitor nothing was sent, and never stores or sends anything.

| Name                          | Type                | Value                                                                                   |
| ----------------------------- | ------------------- | --------------------------------------------------------------------------------------- |
| `TURNSTILE_SITE_KEY`          | var (public)        | Site key of the Turnstile widget (step 4.1)                                             |
| `TURNSTILE_SECRET_KEY`        | secret              | Secret key of the Turnstile widget                                                      |
| `FORM_SIGNING_SECRET`         | secret              | Random value of at least 32 characters: `openssl rand -base64 48`                       |
| `LEAD_TO_EMAIL`               | secret              | Where leads go. **Must be a verified destination address** from step 3.2                |
| `LEAD_FROM_EMAIL`             | secret              | Sender on your domain, e.g. `forms@actevidence.tech` (Email Routing must be enabled)    |
| `TURNSTILE_ALLOWED_HOSTNAMES` | var, optional       | Comma-separated hostnames Turnstile may report. Defaults to the request's hostname      |
| `EMAIL`                       | binding (in config) | `send_email` binding, already in `wrangler.jsonc`                                       |
| `FORM_RATE_LIMITER`           | binding (in config) | Rate limit of 5 requests / 60 s per IP, already in `wrangler.jsonc`                     |

### 4.1 Turnstile widget

Cloudflare → **Turnstile → Add widget**:

- Name: `ActEvidence contact form`.
- Hostnames: `actevidence.tech`, `www.actevidence.tech`, and your `*.workers.dev` hostname if you test there.
- Widget mode: **Managed**. The page renders it with `appearance: interaction-only`, so most visitors see nothing.

Copy the site key and the secret key.

### 4.2 Set the values

```sh
npx wrangler secret put TURNSTILE_SECRET_KEY
npx wrangler secret put FORM_SIGNING_SECRET
npx wrangler secret put LEAD_TO_EMAIL
npx wrangler secret put LEAD_FROM_EMAIL
```

`TURNSTILE_SITE_KEY` is public. Add it to `wrangler.jsonc`:

```jsonc
"vars": { "TURNSTILE_SITE_KEY": "0x4AAAA..." }
```

You can also set it in the dashboard: Workers → actevidence-web → Settings → Variables.

Keeping `LEAD_TO_EMAIL` as a secret keeps your personal address out of the repository. To make Cloudflare refuse any other recipient, you can also set `"destination_address"` on the `send_email` binding. That puts the address in the repository.

### 4.3 Local testing

Copy `.dev.vars.example` to `.dev.vars`, fill it in, then `npm run build && npm run preview`. Cloudflare's documented Turnstile test keys are listed in the example file. Locally, Wrangler simulates `send_email` and does not deliver mail.

## 5. Build and deploy

```sh
npm run deploy        # = npm run build:production && wrangler deploy
```

The first deploy creates the Worker `actevidence-web` and serves it at `actevidence-web.<account>.workers.dev`.

## 6. Custom domain

Once the zone is **Active** (step 2.5), either:

- uncomment `routes` in `wrangler.jsonc` and deploy again:

  ```jsonc
  "routes": [
    { "pattern": "actevidence.tech", "custom_domain": true },
    { "pattern": "www.actevidence.tech", "custom_domain": true }
  ]
  ```

- or use the dashboard: Workers → actevidence-web → Settings → **Domains & Routes → Add → Custom domain**.

Canonical URLs use the apex. Redirect `www` there: Cloudflare → **Rules → Redirect Rules → Create rule** from the template _Redirect from WWW to root_ (301, preserve path and query).

## 7. Verify after going live

```sh
curl -sI https://actevidence.tech/ | grep -iE 'strict-transport|content-security|x-frame|x-content-type'
curl -s https://actevidence.tech/api/review-request/ | head -c 200   # "configured":true once secrets are set
curl -sI https://www.actevidence.tech/ | grep -i location            # 301 to the apex
```

Then submit the form once from a real browser and confirm the email arrives with `Reply-To` set to the submitter.

## Other hosts

The pages are plain static files in `dist/client/`. Only `src/pages/api/review-request.ts` and the bindings are Cloudflare-specific. To move hosts:

- swap the Astro adapter;
- replace `send_email` with that host's email API in `src/lib/form/handler.ts`;
- replace the rate limiter binding;
- port `public/_headers` to the new host's header configuration.
