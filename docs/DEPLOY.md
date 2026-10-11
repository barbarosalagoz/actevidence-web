# Deploy runbook

The approved topology (docs/HOSTING.md) as steps. Nothing in the repository provisions anything:
every step below is done by hand, in this order. The configuration it uses is in `infra/deploy/`,
checked in CI (`deploy.yml`, `security.yml`). The **launch checklist** at the end is the order of the
whole launch.

Conventions: *workstation* is your PC (`odeux` on the tailnet; it deploys, verifies images and runs the
engine; the former laptop is decommissioned and keeps nothing), *server* is the Hetzner CX23
(`actevidence-api` on the tailnet). Secrets go into the password manager as they are created.

**State (4 October 2026):** steps 1 to 13 are done and release v1.0.1 is live; see the launch checklist for
the dates. Open: the end-to-end production scan (item 14, waits for the lead-forms phase), the legal pages
and the live form test (items 15 and 16) and the repository security settings (item 17). Recurring dates
are under "Dates to keep".

## 0. Before you start

- A password manager entry per secret below, and one for the pgBackRest passphrase **offline** as well.
- Accounts: Cloudflare (free), Hetzner Cloud, Tailscale (Personal), Healthchecks.io (free), UptimeRobot
  (free), an SMTP relay for notification emails (step 2), GitHub (already).
- Data processing agreements accepted in each dashboard where offered: Hetzner, Cloudflare, Tailscale,
  GitHub, the SMTP relay, Healthchecks.io.
- On the workstation: Docker with buildx, `cloudflared`, `tailscale`, `gh`, and **cosign v3** (to verify image
  signatures before the server pulls them; https://docs.sigstore.dev/cosign/system_config/installation/).

## 1. DNS: move actevidence.tech from Hostinger to Cloudflare

1. Cloudflare → *Add a site* → `actevidence.tech`, Free plan. Cloudflare imports the existing records.
   Compare them with Hostinger's DNS zone and add anything missing. Remove records that point at
   Hostinger hosting you no longer use.
2. At Hostinger, if DNSSEC is on for the domain, **turn it off first** and wait for the DS record to
   disappear (otherwise resolution breaks during the move).
3. Hostinger → Domains → actevidence.tech → DNS / Nameservers → *Change nameservers* → the two
   Cloudflare nameservers shown in step 1.
4. Wait for Cloudflare to show the zone as **Active** (minutes to 24 hours).
5. Cloudflare → DNS → Settings → *Enable DNSSEC*; add the DS record it shows at Hostinger (Domains →
   DNSSEC). Check with `dig +dnssec actevidence.tech` or dnsviz.net.
6. Cloudflare → SSL/TLS: mode **Full (strict)**; *Always Use HTTPS* on; minimum TLS 1.2; HSTS stays in
   the site's own headers (web/), not here.

## 2. Email: barbaros@actevidence.tech (Google Workspace) and notifications

Email runs on Google Workspace (since 30 September 2026; the privacy notice says so).

1. `barbaros@actevidence.tech` is a Google Workspace mailbox. **Do not enable Cloudflare Email Routing**: it
   replaces the MX records. In Cloudflare DNS (all records *DNS only*, not proxied):
   - MX: `actevidence.tech` → `smtp.google.com`, priority 1. No other MX records.
   - SPF, one TXT record on `actevidence.tech`: `v=spf1 include:_spf.google.com ~all`.
   - DKIM: Google Admin console → Apps → Google Workspace → Gmail → *Authenticate email* → generate a
     2048-bit key with the selector `google`; add it as TXT `google._domainkey`; then *Start
     authentication* in the console.
   - DMARC, unchanged: TXT `_dmarc` `v=DMARC1; p=quarantine;`.
2. Notifications from the API (`forms@actevidence.tech`, identifiers only) need an SMTP relay (Google
   Workspace's SMTP relay service or another relay with a DPA). **Launch decision (4 October 2026): the API
   starts without `SMTP_URL`**; notifications wait in its outbox until the lead-forms phase chooses the relay. A relay other than Google adds its include
   to the one SPF record and its own DKIM record; the server's `smtp_url` secret is
   `smtps://<user>:<password>@<host>:465` (step 8).
3. DMARC: add `rua=mailto:barbaros@actevidence.tech`, and move to `p=reject` once reports show only Google
   and the relay sending.
4. Test: mail barbaros@actevidence.tech from another account; it arrives in the mailbox. Send one from it
   and check the headers show `spf=pass`, `dkim=pass` and `dmarc=pass`.

## 3. Cloudflare R2 (backups) and Turnstile

1. R2 → *Create bucket* `actevidence-backups`, location **EU jurisdiction**. Object lifecycle rules:
   none (pgBackRest expires backups itself).
2. R2 → *Manage API tokens* → *Create* → **Object Read & Write**, *Apply to specific buckets only*:
   `actevidence-backups`. Note the access key id, the secret, and the EU endpoint
   `https://<account-id>.eu.r2.cloudflarestorage.com` (without `https://` in pgbackrest.conf).
3. Turnstile → *Add widget* → hostname `actevidence.tech`, mode *Managed*. Note the site key (server
   env) and the secret key (server secret, step 8).

## 4. Tailscale

1. Admin console → *Access controls*: paste `infra/deploy/tailscale-policy.hujson` with your login in
   place of `you@example.com`. Save (its tests must pass).
2. *Settings → Keys* → *Generate auth key*: **one-off**, **pre-approved**, tags **tag:server**, expiry
   1 hour. Keep it for step 5 only; it is consumed and destroyed on first boot.
3. Your workstation is on the tailnet (`tailscale status`).

## 5. Hetzner server

1. Hetzner Cloud → project → *Firewalls* → create `actevidence-deny-all` with **no inbound rules**
   (outbound: allow all).
2. *Create server*: location Falkenstein (Germany); image **Ubuntu 26.04**; type **CX23** (if out of stock:
   **CAX11**, Arm; every image is multi-arch); public IPv4 and IPv6 on (IPv4 is needed to pull from GHCR);
   firewall `actevidence-deny-all` (any name; what matters is **no inbound rules**); Hetzner backups **on
   for the first three months**, off once a restore from R2 has been exercised for real (decided 4 October
   2026); no SSH key in Hetzner's field (the cloud config puts your key on the `deploy` user).
3. *Cloud config*: paste `infra/deploy/server/cloud-init.yaml` after replacing the two placeholders: your
   SSH public key (`~/.ssh/actevidence_prod.pub`, a key kept for this server only) and the Tailscale auth
   key from step 4. A server created without the cloud config has none of the host baseline and cannot be
   fixed in place: delete it and create it again with the config.
4. Create. First boot takes a few minutes (packages, Docker, Tailscale, firewall, units).

## 6. First login and checks (over the tailnet only)

```sh
tailscale status | grep actevidence-api          # the server joined as tag:server
ssh deploy@actevidence-api
sudo nft list table inet actevidence              # default drop, tailscale0 and loopback only
sudo sshd -T | grep -E 'permitrootlogin|passwordauthentication|allowusers|authenticationmethods'
sudo fail2ban-client status sshd
systemctl list-timers 'actevidence*'
cat /etc/actevidence/tailscale-authkey            # must not exist (destroyed after use)
```

From outside the tailnet, `nc -vz <public-ip> 22` must time out. In the Tailscale console, disable key
expiry for `actevidence-api` (tagged nodes may already have it off).

## 7. Images

1. Tag a release on `main` after the PRs are merged: `git tag v1.0.0 && git push origin v1.0.0`. The
   `images` workflow pushes all images to GHCR (multi-arch), **signs each digest with cosign** (keyless,
   GitHub OIDC), verifies the signature, and lists the digests in the run summary.
2. GitHub → *Settings → Developer settings → Personal access tokens (classic)* → a token with only
   `read:packages`, expiry 90 days. Log in with it **on the server and on the workstation** (the workstation needs it
   to read the signatures of the private packages):
   `echo <token> | docker login ghcr.io -u <user> --password-stdin`.
3. **Verify before anything is pulled.** On the workstation, put the digests you are about to use in a file and
   check them:

   ```sh
   cat > /tmp/release.env <<'X'
   POSTGRES_IMAGE=ghcr.io/barbarosalagoz/actevidence-postgres@sha256:…
   API_IMAGE=ghcr.io/barbarosalagoz/actevidence-api@sha256:…
   X
   infra/deploy/verify-images.sh /tmp/release.env      # "all 2 image signature(s) verified"
   ```

   The script refuses any image that is not pinned by digest, or that is not signed by this repository's
   `images.yml` workflow on a `v*` tag (issuer `https://token.actions.githubusercontent.com`). The manual
   equivalent for one image:
   `cosign verify ghcr.io/barbarosalagoz/actevidence-api@sha256:… --certificate-oidc-issuer https://token.actions.githubusercontent.com --certificate-identity-regexp '^https://github\.com/barbarosalagoz/actevidence-web/\.github/workflows/images\.yml@refs/tags/v[0-9]+\.[0-9]+\.[0-9]+$'`.
   Only digests that pass go into `/etc/actevidence/actevidence.env` (step 8). `sync.sh` checks them again
   before every restart. Never edit the digests on the server and restart by hand: that skips the check.

## 8. Secrets and settings on the server

The settings file comes first, because `sync.sh` reads the image digests from it before it copies anything.
On the workstation, make `actevidence.env` from `infra/deploy/server/env.example`: the two verified digests
from step 7, the Turnstile site key (step 3) and the rest. Then:

```sh
scp -i ~/.ssh/actevidence_prod actevidence.env deploy@actevidence-api:/tmp/actevidence.env
ssh -i ~/.ssh/actevidence_prod deploy@actevidence-api \
  'sudo install -m 0640 -o root -g actevidence /tmp/actevidence.env /etc/actevidence/actevidence.env && rm /tmp/actevidence.env'
infra/deploy/sync.sh deploy@actevidence-api      # verifies the digests, copies compose, tunnel ingress, PostgreSQL bootstrap files
```

(The first run's restart fails until the steps below are done; that is expected.)

On the server:

1. The settings file is in place (above); re-check it: `sudo cat /etc/actevidence/actevidence.env`.
2. `sudo actevidence-secrets`: creates the database passwords and URLs, the form signing and IP-hash
   keys, and the staff token (**printed once**: store it now). It lists what is still missing.
3. The four files you provide, in `/etc/actevidence/secrets/` (then run `sudo actevidence-secrets` again
   to fix owners and modes):
   - `pgbackrest.conf`: from `/opt/actevidence/infra/deploy/server/pgbackrest.conf.example`, with the R2 endpoint and token
     (step 3) and a new 64-character passphrase (password manager **and** offline copy).
   - `tunnel_credentials.json`: step 9.
   - `turnstile_secret_key`: step 3.
   - `smtp_url`: step 2. **At launch it is empty**, which the API reads as unset (notifications stay in
     the outbox): `sudo install -o 65532 -g 65532 -m 0400 /dev/null /etc/actevidence/secrets/smtp_url`.
4. `/etc/actevidence/alerts.env` comes at step 11, with the Healthchecks.io ping URLs. Until it exists the
   backup and host-check scripts run without pinging and say so in their log.

## 9. Cloudflare Tunnel (locally managed; ingress in the repository)

On the workstation:

```sh
cloudflared tunnel login                              # authorises the actevidence.tech zone
cloudflared tunnel create actevidence-api             # writes ~/.cloudflared/<id>.json
cloudflared tunnel route dns actevidence-api api.actevidence.tech
scp ~/.cloudflared/<id>.json deploy@actevidence-api:/tmp/tunnel_credentials.json
```

On the server: `sudo mv /tmp/tunnel_credentials.json /etc/actevidence/secrets/ && sudo actevidence-secrets`.
Delete the workstation copy once the tunnel runs. The ingress (`infra/deploy/server/cloudflared.yml`) routes
only `api.actevidence.tech` → `api:8080`.

## 10. Start, backups, staff access

```sh
sudo systemctl start actevidence && docker compose --env-file /etc/actevidence/actevidence.env \
  -f /opt/actevidence/infra/deploy/server/compose.yml ps           # all healthy
C="docker compose --env-file /etc/actevidence/actevidence.env -f /opt/actevidence/infra/deploy/server/compose.yml"
$C exec -u postgres postgres pgbackrest --stanza=actevidence stanza-create
$C exec -u postgres postgres pgbackrest --stanza=actevidence check
sudo systemctl start actevidence-backup@full                        # first full backup now
sudo systemctl start actevidence-backup-full.timer actevidence-backup-diff.timer   # enabled at boot; start them now
sudo tailscale serve --bg --tcp 8081 tcp://127.0.0.1:8081           # staff listener on the tailnet
curl -fsS https://api.actevidence.tech/healthz                      # from anywhere: through the tunnel
```

From the workstation (tailnet): `curl -H "Authorization: Bearer <staff token>" http://actevidence-api:8081/staff/v1/leads`.
The same request with a `Cf-Ray` header must return 404.

## 11. Alerts

1. Healthchecks.io (account `barbaros@actevidence.tech`, as is UptimeRobot's; alerts go there) → two checks:
   **host** (period 10 minutes, grace 20 minutes) and **backup** (period 1 day, grace 2 hours). Email
   integration on. Put their ping URLs in `/etc/actevidence/alerts.env`.
2. `sudo systemctl start actevidence-host-checks` and see the host check turn green.
3. UptimeRobot → HTTP(s) monitor on `https://api.actevidence.tech/healthz`, every 5 minutes, email alert.
4. Test once: stop the API (`$C stop api`) and wait for both alerts; start it again.

## 12. The engine on your workstation

On the workstation (never on the server):

```sh
mkdir -p ~/.config/actevidence-engine && chmod 0700 ~/.config/actevidence-engine
docker compose -f infra/compose.engine.yml build
docker run --rm --user "$(id -u):$(id -g)" -v ~/.config/actevidence-engine:/out actevidence-engine:local \
  keygen --out /out/engine_key                                     # prints the public key
curl -fsS -X POST http://actevidence-api:8081/staff/v1/engine-credentials \
  -H "Authorization: Bearer <staff token>" -H "Content-Type: application/json" \
  -d '{"label":"odeux","publicKey":"k4.public.…","validDays":90}' # prints the credential id
echo '<credential id>' > ~/.config/actevidence-engine/engine_credential_id
head -c 48 /dev/urandom | base64 | tr -d '/+=\n' > ~/.config/actevidence-engine/browser_ws_path
chmod 0644 ~/.config/actevidence-engine/engine_credential_id ~/.config/actevidence-engine/browser_ws_path
sudo chown 65532 ~/.config/actevidence-engine/engine_key            # the worker's user; stays 0600
ENGINE_API_BASE=https://api.actevidence.tech ENGINE_SECRETS=~/.config/actevidence-engine \
  docker compose -f infra/compose.engine.yml up -d --wait
docker compose -f infra/compose.engine.yml logs browser | grep browser.ready   # "ok":true
```

File modes, and why: the directory is `0700` (Docker mounts the files as root, so that is no obstacle).
`engine_key` is `0600`, owned by 65532, because the worker refuses a key others can write and runs as that
uid. `engine_credential_id` and `browser_ws_path` are `0644`: the worker (uid 65532) and the browser
(uid 1001) both read `browser_ws_path`, and `head … > file` under a strict umask would leave them `0600`.

To print the public key of an existing key again, run `public-key` **as the uid that owns the file**: the
image's default user is 65532, so before the `chown` add `--user "$(id -u):$(id -g)"`, after it nothing:

```sh
docker run --rm --read-only -v ~/.config/actevidence-engine/engine_key:/key:ro actevidence-engine:local public-key /key
```

The worker makes only outbound HTTPS requests to the API; scans go out through the egress proxy.
Rotate the key every 90 days (register the new one, switch, revoke the old one). Done on 4 October 2026
with the label `odeux` and `validDays: 90`: the credential **expires on 2 January 2027**. Check that the
sandbox is on (`browser.ready` with `"ok":true`) and that the worker authenticated (the credential's
`lastUsedAt` on the staff listener).

## 13. The website

The site can launch on its own, before the server (steps 3–12): as a static site, `/contact/` is an
"Email us" block and nothing talks to the API.

For ActEvidence 2.0, an inquiry-only launch still requires the open owner/counsel decisions in
`PRE_LAUNCH_OWNER_DECISIONS.md`. PR approval, build success and draft exclusion do not close the legal,
privacy, qualification, offer, billing or supervised-pilot gates. The default release keeps
`PUBLIC_ENV__CONTACT_FORM` unset and `PUBLIC_ENV__API_BASE` empty. Any further push, merge and production
deployment require their separate explicit owner authorizations; the commands below are release
instructions, not evidence that a release was approved or performed.

**Draft terms exclusion.** The draft is retained as `web/pages/terms/DraftPage.tsx` and
`web/pages/terms/draftConfig.ts`, including its four counsel placeholders. These ordinary filenames
prevent Vike page discovery. No terms HTML, pageContext JSON, route metadata, bundled draft text or
source map containing the draft may enter `web/dist/client`, the only serving directory configured in
`web/wrangler.jsonc`. Both build commands run `scripts/draft-exposure.mjs` through postbuild and fail on
draft exposure. There is no `LEGAL_DRAFTS` exemption; production also fails on every `[TO COMPLETE]`
marker in public HTML. Existing privacy, cookies and imprint pages remain published and subject to
their unresolved review requirements. Publishing final terms requires explicit legal/owner approval
before re-registering the page and deliberately updating the draft-output guard and 404 expectations.

**Verification has two targets** in `.github/workflows/live-check.yml`:

| Trigger / job | Target and checks |
| --- | --- |
| Relevant PR opened, synchronized, reopened or marked ready / `live` | Builds the proposed PR merge revision with `npm run build:production`, then runs the default browser suite on a fresh loopback static preview with `LIVE_BASE` unset, forms disabled and no API. Checks include EN/TR routes, navigation, headers, accessibility, privacy and draft-route/artifact 404s. This runs for draft PRs too; the separate existing heavy CI jobs still require the ready-for-review/full-CI process. |
| Manual workflow dispatch after authorized deployment / `production` | Checks `https://actevidence.tech` using the workflow at the deployed source revision. Requires live route and draft-artifact status codes, security headers, no unexpected cookies, HTTP-to-HTTPS and www-to-apex redirects (including www path/query preservation), and live browser/privacy checks. |

PR triggers require `web/**` or this workflow in the PR's changed-file set. A PR containing only
documentation changes does not trigger it; PR #57 includes website/workflow changes, so a later
documentation-only commit pushed to that PR still triggers proposed-build verification. PR checks use
loopback output and do not publish a preview or inspect the older production website. Production
verification stays manual. Before a release, review applicable CI for the exact revision, complete the
existing full-CI review and obtain separate merge/deployment authorization. Do not bypass failed checks.

**How wrangler authenticates.** Never use `wrangler login`: we use a scoped API token deliberately, not
the OAuth session, which can do everything the account can. The token lives in
`~/.config/actevidence/cloudflare-api-token` (mode 600) on the deploying machine and nowhere else. Load it
into `CLOUDFLARE_API_TOKEN` for one command at a time, so it stays out of the shell, history and files:

```sh
CLOUDFLARE_API_TOKEN="$(cat ~/.config/actevidence/cloudflare-api-token)" npx wrangler whoami
CLOUDFLARE_API_TOKEN="$(cat ~/.config/actevidence/cloudflare-api-token)" npx wrangler deploy
```

Run `whoami` first. If a deploy fails on a missing permission, add that permission to the token in the
Cloudflare dashboard (My Profile → API Tokens); don't fall back to `wrangler login`.

1. After authorization, check out the approved source revision. In `web/`, install with `npm ci` and
   run `npm run build:production` with the default email-only settings above. Require zero public
   placeholders and no draft exposure. Verify `/terms`, `/terms/`, `/terms.html`, `/terms/index.html`,
   `/terms/index.pageContext.json`, `/terms.pageContext.json` and `/pages/terms/DraftPage.tsx` return 404
   through the generated build's static preview; `/terms//` must normalize to `/terms/` and end in 404.
   These checks are in `web/e2e/pages.e2e.ts`. Deploy only the verified `web/dist/client` output with
   `npx wrangler deploy` and the token above (Workers static assets, `web/wrangler.jsonc`, which attaches
   the custom domain `actevidence.tech`). Record the source SHA, deployed Wrangler version and previous
   version for rollback as described below.
2. Cloudflare → SSL/TLS → Edge Certificates: *Always Use HTTPS* on.
3. www → apex: DNS → `AAAA www 100::`, **proxied**; Rules → Redirect Rules → template *Redirect from WWW to
   Root* (301, preserve path and query).
4. HSTS is `max-age=31536000; includeSubDomains` without preload (`web/public/_headers`): one day from
   26 September 2026, raised to one year on 4 October 2026 after a clean week. Preload comes later, and
   only as a deliberate decision: it is hard to undo and binds every subdomain to HTTPS.
5. **After every authorized deploy:** Actions → *live-check* → *Run workflow*, selecting the ref for the
   exact deployed source revision, and record the source/deployment/run association. The `production`
   job must pass live EN/TR routes, `/pricing/`, security headers, redirects, privacy checks and strict
   draft-route/direct-artifact 404s. `/terms/` must be inaccessible, not merely unlisted or noindex.
   Investigate a failure; do not weaken checks to accommodate an older deployment. The `live` PR job is
   skipped during manual dispatch. (The Turkish site and `/pricing/` were first deployed on 1 October
   2026; the temporary `new_pages` switch is gone.)
6. **Future form phase, separately authorized:** obtain owner/counsel approval of EN/TR privacy notices
   and processing/retention arrangements, and confirm API, SMTP relay and fulfillment readiness before
   enabling intake. Then, only for that approved phase,
   `PUBLIC_ENV__CONTACT_FORM=1 PUBLIC_ENV__API_BASE=https://api.actevidence.tech npm run build:production`
   and deploy. Submit the contact form and a scan request on the live site; the notification arrives; the
   lead is in the staff API.

## Reports: build, review, release (staff, tailnet only)

Nothing is built or released automatically, and nothing is sent to the client by the system.

```sh
S=http://actevidence-api:8081; H="Authorization: Bearer <staff token>"
# 1. Every finding of the request has a decision (approved, rejected); then build a draft from the approved ones:
curl -fsS -X POST -H "$H" $S/staff/v1/scan-requests/<request id>/reports      # -> id, version, contentSha256
# 2. Review the draft (audited), then approve exactly what you read:
curl -fsS -H "$H" $S/staff/v1/reports/<report id>
curl -fsS -X POST -H "$H" -H 'Content-Type: application/json' $S/staff/v1/reports/<report id>/approve \
  -d '{"contentSha256":"<hash>","note":"checked"}'
# 3. Release: a separate step that repeats the hash and the confirmation phrase:
curl -fsS -X POST -H "$H" -H 'Content-Type: application/json' $S/staff/v1/reports/<report id>/release \
  -d '{"contentSha256":"<hash>","confirm":"RELEASE <report id>"}'
```

Each step writes an audit-log entry. A request can have one released report; to change it, build a new
version before releasing. Then render the PDF on the workstation and send it to the client yourself:

```sh
curl -fsS -H "$H" $S/staff/v1/reports/<report id> > report.json
curl -fsS -H "$H" $S/staff/v1/evidence/<evidence id>/content -o evidence/<evidence id>.png   # each masked screenshot
report/.venv/bin/actevidence-report render report.json --lang tr --out report-tr.pdf --evidence-dir evidence/
```

The renderer (report/README.md) refuses a draft and any content that does not hash to `contentSha256`; the
hash is printed on every page.

## Releases and rollbacks

- **Release:** merge to `main`, tag `vX.Y.Z`, take the digests from the `images` run summary, verify them
  (step 7.3), update `/etc/actevidence/actevidence.env`, then `infra/deploy/sync.sh deploy@actevidence-api`.
  It verifies the configured digests' signatures again and stops on any failure, then restarts the stack
  (migrations run first).
- **Rollback:** put the previous digests back and `sudo systemctl restart actevidence`. Migrations are
  forward-only: a release that adds one is rolled back by a new release, not by an older image.
- **Engine release (workstation):** before rebuilding, tag the running images
  `actevidence-{engine,browser,egress}:rollback-<old version>` and save `docker inspect` of the three containers
  under `~/.config/actevidence/releases/<date>-engine-<version>/` (outside Git, no secrets). Rebuild with
  `docker compose -f infra/compose.engine.yml build`, smoke-test the rebuilt images on an isolated compose
  project (`COMPOSE_PROJECT_NAME=actevidence-audit`, `infra/engine-e2e.sh` and `infra/demo.sh`), then
  `ENGINE_API_BASE=https://api.actevidence.tech ENGINE_SECRETS=~/.config/actevidence-engine docker compose -f
  infra/compose.engine.yml up -d --wait` (add `--force-recreate browser` if the browser image did not change
  hash but should be restarted). Verify `browser.ready` with `"ok":true`, the worker's version and the
  credential's `lastUsedAt`. Rollback: `infra/deploy/engine-rollback.sh <old version>`.
- **Website release:** record the current version with `npx wrangler deployments list` before `npx wrangler
  deploy` (step 13), and record the approved source SHA and new Wrangler version. Rollback is
  `npx wrangler rollback <previous version id>` (token as in step 13); the selected version must also
  satisfy draft exclusion and terms/artifact 404s. After either authorized operation, manually run
  `live-check` at its deployed source revision and require the `production` job to pass. PR build
  verification does not replace this live check.
- **Credential or token leak:** revoke the engine credential (staff API) or rotate the staff token
  (`sudo rm /etc/actevidence/secrets/staff_token_sha256 && sudo actevidence-secrets`, restart); rotate a
  database password by editing both files and running `ALTER ROLE … PASSWORD` as the superuser.

## Engine and website releases

| Date (UTC) | Component | Source commit | What runs | Rollback reference | Checks |
|---|---|---|---|---|---|
| 2026-10-04 13:03 | engine 0.1.0 (workstation) | v1.0.1 (`5c161e7`) | images built on odeux | tagged `*:rollback-0.1.0` on 2026-10-05 | step 12 checks |
| 2026-10-05 12:07 (worker), 12:08 (browser) | engine 0.2.0 (workstation) | `2b52378` | `actevidence-engine:local` 530e903720d8, `actevidence-egress:local` 3428dab10bf3, `actevidence-browser:local` e7091a40cb35 | `*:rollback-0.1.0`; `~/.config/actevidence/releases/2026-10-05-engine-0.2.0/` | isolated-stack smoke (18 e2e checks, demo released with 0.2.0 wording); `browser.ready` sandbox ok; credential `odeux` used after restart |
| 2026-10-04 10:45 | website | `12af501` (#46) | Wrangler version `a3ae2514-9182-4f8e-834a-1a8a4d582a2d` | previous Wrangler version | live-check |
| 2026-10-05 12:10 | website | `2b52378` | Wrangler version `531db000-ad79-4934-b4fc-dd848a216a64` | `a3ae2514-9182-4f8e-834a-1a8a4d582a2d` | content rules on the live HTML; [live-check run 37307763022](https://github.com/barbarosalagoz/actevidence-web/actions/runs/37307763022) passed |

The server (API image v1.0.1, PostgreSQL, tunnel) was not changed by either release.

## Quarterly restore drill against R2

On the workstation: `infra/backup/restore-drill-r2.sh`. It needs the release file with the PostgreSQL image
digest (`RELEASE_ENV`, default the newest `~/.config/actevidence/release-*.env`), the `actevidence-api` SSH
host, and the R2 token and the pgBackRest passphrase in the GNOME keyring (`secret-tool`: service
`r2-pgbackrest` with the fields `endpoint`, `access_key`, `secret_key`; service `pgbackrest-cipher` with
`passphrase`). The script:

1. renders `pgbackrest.conf` from `infra/deploy/server/pgbackrest.conf.example` and the keyring into
   `/dev/shm` (shredded on exit) and runs `pgbackrest info` against R2;
2. restores the latest backup into a throwaway volume and starts PostgreSQL on it with `archive_mode=off`
   (WAL is replayed with `archive-get`, which only reads: the drill never pushes to R2);
3. compares the row count of every `app` table with production over the tailnet and prints the diff
   (rows written since the backup are expected; anything else is a finding);
4. removes the container, the volume and the configuration.

Record the date and the result under "Dates to keep". A failed drill is an incident: the backups are
not restorable until it passes again.

## Dates to keep

| What | When | Where it is written |
|---|---|---|
| Launch (v1.0.1 live) | 4 October 2026 | this file, launch checklist |
| Engine 0.2.0 on the workstation; website version `531db000` | 5 October 2026 | this file, "Engine and website releases" |
| First full backup in R2 (`20261004-120631F`) | 4 October 2026 12:06 UTC | Healthchecks.io backup check pings from the first differential at 02:33 UTC |
| Restore drill against R2 | passed 4 October 2026 12:57 UTC; next by **4 January 2027**, then quarterly | this table |
| Engine credential `odeux` | expires **2 January 2027**; register a new key, switch, revoke the old one before then | step 12 |
| Hetzner backup add-on | review on **4 January 2027** (three months after launch); off once an R2 restore has been needed for real | HOSTING.md |
| Dependabot / `images` / nightly CI | continuous | GitHub Actions |

## Launch checklist (in order)

Dates are the day the item was checked, all in 2026.

1. [x] **4 Oct** — PRs merged; `v1.0.0` tagged (main `6f73fb9`), then `v1.0.1` the same day (main
       `5c161e7`: an empty secret file means unset, launch without `SMTP_URL`); images published and
       signed; digests verified with `verify-images.sh` (step 7), kept in `~/.config/actevidence/release-v1.0.1.env`.
2. [x] **by 4 Oct** — Password manager and keyring ready; DPAs accepted and filed (Hetzner, Cloudflare,
       Tailscale, GitHub, Healthchecks.io, UptimeRobot). SMTP relay: deferred to the lead-forms phase.
3. [x] **before 4 Oct** — Cloudflare zone active (nameservers at Cloudflare), DNSSEC on, SSL Full (strict).
4. [x] **30 Sep** — Google Workspace MX, SPF and DKIM in place, DMARC unchanged (no Email Routing);
       barbaros@actevidence.tech tested. SMTP relay records: with the relay, lead-forms phase.
5. [x] **by 4 Oct** — R2 bucket `actevidence-backups` (EU) and bucket-scoped token; Turnstile widget (keys in
       the keyring).
6. [x] **4 Oct** — Tailscale policy saved, its tests pass; one-off tagged auth key used by the cloud config.
7. [x] **4 Oct** — Hetzner firewall with no inbound rules; CX23 `actevidence-api` created in Falkenstein with
       the cloud config, Ubuntu 26.04.1 (a first server created without the config was deleted and
       recreated).
8. [x] **4 Oct** — Server checks from step 6 pass; port 22 closed from the internet; first-boot security
       updates and the reboot onto the new kernel seen.
9. [x] **4 Oct** — GHCR login; `sync.sh`; `actevidence.env` (v1.0.1 digests); `actevidence-secrets` (18 files,
       `smtp_url` empty); staff token stored. Two runbook fixes on the way: file modes in `sync.sh` (#48),
       alerts file optional before step 11 (#49).
10. [x] **4 Oct** — Tunnel `actevidence-api` created, `api.actevidence.tech` routed, credentials on the
        server; local copies shredded.
11. [x] **4 Oct 12:06 UTC** — pgbackrest.conf with the passphrase (stored twice); stack healthy; stanza
        created; WAL archiving to R2 works; first full backup `20261004-120631F` (3.7 MB, aes-256-cbc);
        `tailscale serve` for the staff listener (200 with the token, 401 without, 404 with Cloudflare's headers).
12. [x] **4 Oct** — Alerts: Healthchecks.io (host, backup), UptimeRobot; one deliberate failure (API stopped)
        emailed by both; host check green again after the restart and after the reboot.
13. [x] **4 Oct 12:57 UTC** — First restore drill against R2 passed on the workstation (15 tables, counts
        identical); quarterly afterwards, next by 4 January 2027.
14. [~] **4 Oct 13:03 UTC** — Engine on the workstation: key, credential (`odeux`, expires 2 January 2027),
        `browser.ready` with the sandbox verified, worker authenticated. **Open:** one approved scan of a
        site you own end to end (finding in the review queue, evidence visible to staff): needs the
        lead-forms phase (Turnstile on the public route, or a staff route to create a request).
15. [ ] Legal pages and engagement arrangements approved by owner/counsel (privacy with the retention
        periods, cookies, imprint and terms). Until final terms are explicitly approved for publication,
        keep the draft source/placeholders unregistered and excluded from every public artifact;
        `/terms/` and direct artifacts must return 404. Owner/counsel must decide whether this permits a
        limited inquiry-only launch; the legal gate remains open. Require zero public placeholders, a
        passing `build:production`, separate deployment authorization and passing manual production
        verification after deployment; confirm custom domains. There is no `LEGAL_DRAFTS` exemption to
        remove. Final terms publication needs the deliberate source/guard/test update in step 13.
16. [ ] Live test: contact form and scan request, notification received (needs the SMTP relay), lead and
        request visible on the staff listener; `https://actevidence.tech/.well-known/security.txt` correct.
17. [ ] Enable Dependabot security updates and secret scanning in the repository settings (and GitHub
        Code Security, if you want CodeQL results in the Security tab).
