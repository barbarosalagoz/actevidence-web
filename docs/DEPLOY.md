# Deploy runbook

The approved topology (docs/HOSTING.md) as steps. Nothing in the repository provisions anything:
every step below is done by hand, in this order. The configuration it uses is in `infra/deploy/`,
checked in CI (`deploy.yml`, `security.yml`). The **launch checklist** at the end is the order of the
whole launch.

Conventions: *laptop* is your machine (also the engine machine), *server* is the Hetzner CX23
(`actevidence-api` on the tailnet). Secrets go into the password manager as they are created.

## 0. Before you start

- A password manager entry per secret below, and one for the pgBackRest passphrase **offline** as well.
- Accounts: Cloudflare (free), Hetzner Cloud, Tailscale (Personal), Healthchecks.io (free), UptimeRobot
  (free), mailbox.org (email for the domain and notification sending, step 2), Anthropic (the AI
  assistant's model, step 13a; optional until the assistant is switched on), GitHub (already).
- Data processing agreements accepted in each dashboard where offered: Hetzner, Cloudflare, Tailscale,
  GitHub, mailbox.org, Anthropic, Healthchecks.io. Note each processor's legal name and address from its
  agreement: the privacy notice needs them.
- On the laptop: Docker with buildx, `cloudflared`, `tailscale`, `gh`.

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

## 2. Email: mailbox.org (hello@actevidence.tech and lead notifications)

mailbox.org (Germany) hosts all mail for the domain: it receives `hello@actevidence.tech` (the site's
contact address) and sends the API's lead notifications from `notifications@actevidence.tech` to
`barbaros@actevidence.tech`. There is no Cloudflare Email Routing and no separate SMTP relay.

1. mailbox.org → add the custom domain `actevidence.tech`. The panel shows the exact DNS records to
   create. **Copy every value from the mailbox.org panel**, never from this runbook or memory:
   - the **verification TXT** record (proves you own the domain),
   - the **MX** records,
   - the **SPF** TXT record on `actevidence.tech` (exactly one SPF record for the domain; merge if another
     service ever needs one),
   - the **DKIM CNAME** records,
   - **DMARC**: `_dmarc.actevidence.tech TXT "v=DMARC1; p=none; rua=mailto:<reporting address>"`, with
     a reporting address you read (for example an alias `dmarc-reports@actevidence.tech`).
2. Create them in Cloudflare DNS (step 1) with the proxy **off (DNS only, grey cloud)** on every one:
   mail records must never be proxied. Remove any old MX, SPF or DKIM records left from Hostinger.
3. In mailbox.org: create the addresses `hello@`, `notifications@` and `barbaros@actevidence.tech`
   (mailboxes or aliases), make sure the SMTP login may send as `notifications@actevidence.tech`, and
   create an **app-specific password** for SMTP (never the account password). It goes into the server
   secret `smtp_password` (step 8); the login goes into `SMTP_USER` in `actevidence.env`.
4. SMTP settings (in `actevidence.env`, defaults in `env.example`): `SMTP_HOST=smtp.mailbox.org`,
   `SMTP_PORT=465` (implicit TLS) or `587` (STARTTLS). The API verifies the server certificate and refuses
   any other mode in production.
5. **Verify every mail record after the nameserver move from Hostinger** (step 1 can drop records that
   were not imported): once the Cloudflare zone is active, check each one against Cloudflare's nameservers
   and a public resolver, and in the mailbox.org domain check:

   ```sh
   for t in MX TXT; do dig +short "$t" actevidence.tech @1.1.1.1; done
   dig +short TXT _dmarc.actevidence.tech @1.1.1.1
   dig +short CNAME <each DKIM selector name from the panel>.actevidence.tech @1.1.1.1
   ```

6. Test: mail `hello@actevidence.tech` from another account and receive it; send a mail from
   `notifications@` to an outside mailbox and check its headers show `spf=pass`, `dkim=pass` and
   `dmarc=pass`.
7. DMARC: keep `p=none` and read the aggregate reports. After **two clean weeks** (only mailbox.org
   sending, everything aligned), change the record to `p=quarantine` (keep the `rua` address).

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
3. Your laptop is on the tailnet (`tailscale status`).

## 5. Hetzner server

1. Hetzner Cloud → project → *Firewalls* → create `actevidence-deny-all` with **no inbound rules**
   (outbound: allow all).
2. *Create server*: location Falkenstein, Nuremberg or Helsinki; image **Ubuntu 24.04**; type **CX23**
   (if out of stock: **CAX11**, Arm; every image is multi-arch); public IPv4 and IPv6 on (IPv4 is needed to
   pull from GHCR); firewall `actevidence-deny-all`; backups **off**; no SSH key in Hetzner's field.
3. *Cloud config*: paste `infra/deploy/server/cloud-init.yaml` after replacing the two placeholders: your
   SSH public key (`ssh-ed25519 …`) and the Tailscale auth key from step 4.
4. Create. First boot takes a few minutes (packages, Docker, Tailscale, firewall, units).

## 6. First login and checks (over the tailnet only)

```sh
tailscale status | grep actevidence-api          # the server joined as tag:server
ssh deploy@actevidence-api
sudo nft list table inet actevidence              # default drop, tailscale0 and loopback only
sudo sshd -T | grep -E 'permitrootlogin|passwordauthentication|allowusers|authenticationmethods'
sudo fail2ban-client status sshd
systemctl list-timers 'actevidence*'               # includes actevidence-log-retention (daily)
systemd-analyze cat-config systemd/journald.conf | grep -E 'MaxRetentionSec|MaxFileSec'   # 30day, 1day
docker info --format '{{.LoggingDriver}}'         # journald
dpkg -l rsyslog 2>/dev/null | grep -c '^ii'       # 0: journald is the only log store
cat /etc/actevidence/tailscale-authkey            # must not exist (destroyed after use)
```

Logs (containers, SSH, fail2ban, system) are kept for **30 days at most**, as the privacy notice says:
journald keeps 30 days in daily files, `actevidence-log-retention.timer` vacuums it daily, and the host
checks alert if the journal holds anything older than 31 days.

From outside the tailnet, `nc -vz <public-ip> 22` must time out. In the Tailscale console, disable key
expiry for `actevidence-api` (tagged nodes may already have it off).

## 7. Images

1. Tag a release on `main` after the PRs are merged: `git tag v1.0.0 && git push origin v1.0.0`. The
   `images` workflow pushes all images to GHCR (multi-arch) and lists their digests in the run summary.
2. GitHub → *Settings → Developer settings → Personal access tokens (classic)* → a token with only
   `read:packages`, expiry 90 days. On the server: `echo <token> | docker login ghcr.io -u <user> --password-stdin`.

## 8. Secrets and settings on the server

From the laptop, copy the files the server runs:

```sh
infra/deploy/sync.sh deploy@actevidence-api      # compose, tunnel ingress, PostgreSQL bootstrap files
```

(The first run's restart fails until the steps below are done; that is expected.)

On the server:

1. `sudo install -m 0640 -g actevidence /opt/actevidence/infra/deploy/server/env.example /etc/actevidence/actevidence.env`,
   then fill in the two image digests from step 7, the Turnstile site key and the rest.
2. `sudo actevidence-secrets`: creates the database passwords and URLs, the form signing and IP-hash
   keys, and the staff token (**printed once**: store it now). It lists what is still missing.
3. The four files you provide, in `/etc/actevidence/secrets/` (then run `sudo actevidence-secrets` again
   to fix owners and modes):
   - `pgbackrest.conf`: from `/opt/actevidence/infra/deploy/server/pgbackrest.conf.example`, with the R2 endpoint and token
     (step 3) and a new 64-character passphrase (password manager **and** offline copy).
   - `tunnel_credentials.json`: step 9.
   - `turnstile_secret_key`: step 3.
   - `smtp_password`: the mailbox.org app-specific password (step 2).
   - `anthropic_api_key` (optional): created empty by `actevidence-secrets`; the AI assistant stays off
     until you put a key in it (step 13a).
4. `/etc/actevidence/alerts.env` (step 11): `HC_HOST_URL=…` and `HC_BACKUP_URL=…`.

## 9. Cloudflare Tunnel (locally managed; ingress in the repository)

On the laptop:

```sh
cloudflared tunnel login                              # authorises the actevidence.tech zone
cloudflared tunnel create actevidence-api             # writes ~/.cloudflared/<id>.json
cloudflared tunnel route dns actevidence-api api.actevidence.tech
scp ~/.cloudflared/<id>.json deploy@actevidence-api:/tmp/tunnel_credentials.json
```

On the server: `sudo mv /tmp/tunnel_credentials.json /etc/actevidence/secrets/ && sudo actevidence-secrets`.
Delete the laptop copy once the tunnel runs. The ingress (`infra/deploy/server/cloudflared.yml`) routes
only `api.actevidence.tech` → `api:8080`.

## 10. Start, backups, staff access

```sh
sudo systemctl start actevidence && docker compose --env-file /etc/actevidence/actevidence.env \
  -f /opt/actevidence/infra/deploy/server/compose.yml ps           # all healthy
C="docker compose --env-file /etc/actevidence/actevidence.env -f /opt/actevidence/infra/deploy/server/compose.yml"
$C exec -u postgres postgres pgbackrest --stanza=actevidence stanza-create
$C exec -u postgres postgres pgbackrest --stanza=actevidence check
sudo systemctl start actevidence-backup@full                        # first full backup now
sudo tailscale serve --bg --tcp 8081 tcp://127.0.0.1:8081           # staff listener on the tailnet
curl -fsS https://api.actevidence.tech/healthz                      # from anywhere: through the tunnel
```

From the laptop (tailnet): `curl -H "Authorization: Bearer <staff token>" http://actevidence-api:8081/staff/v1/leads`.
The same request with a `Cf-Ray` header must return 404.

## 11. Alerts

1. Healthchecks.io → two checks: **host** (period 10 minutes, grace 20 minutes) and **backup** (period
   1 day, grace 2 hours). Email integration on. Put their ping URLs in `/etc/actevidence/alerts.env`.
2. `sudo systemctl start actevidence-host-checks` and see the host check turn green.
3. UptimeRobot → HTTP(s) monitor on `https://api.actevidence.tech/healthz`, every 5 minutes, email alert.
4. Test once: stop the API (`$C stop api`) and wait for both alerts; start it again.

## 12. The engine on your machine

On the laptop (never on the server):

```sh
mkdir -p ~/.config/actevidence-engine && chmod 0700 ~/.config/actevidence-engine
docker compose -f infra/compose.engine.yml build
docker run --rm --user "$(id -u):$(id -g)" -v ~/.config/actevidence-engine:/out actevidence-engine:local \
  keygen --out /out/engine_key                                     # prints the public key
curl -fsS -X POST http://actevidence-api:8081/staff/v1/engine-credentials \
  -H "Authorization: Bearer <staff token>" -H "Content-Type: application/json" \
  -d '{"label":"laptop","publicKey":"k4.public.…","validDays":90}' # prints the credential id
echo '<credential id>' > ~/.config/actevidence-engine/engine_credential_id
head -c 48 /dev/urandom | base64 | tr -d '/+=\n' > ~/.config/actevidence-engine/browser_ws_path
sudo chown 65532 ~/.config/actevidence-engine/engine_key            # the worker's user; stays 0600
ENGINE_API_BASE=https://api.actevidence.tech ENGINE_SECRETS=~/.config/actevidence-engine \
  docker compose -f infra/compose.engine.yml up -d --wait
docker compose -f infra/compose.engine.yml logs browser | grep browser.ready   # "ok":true
```

The worker makes only outbound HTTPS requests to the API; scans go out through the egress proxy.
Rotate the key every 90 days (register the new one, switch, revoke the old one).

## 13. The website

1. In `web/`: resolve every `[TO COMPLETE]` marker. `npm run build:production` fails while **any** remains,
   on any page, the legal drafts included, and lists them grouped by who must resolve them (owner,
   counsel). Nothing launches until counsel has resolved theirs.
2. `PUBLIC_ENV__API_BASE=https://api.actevidence.tech npm run build:production`, then `npx wrangler deploy`
   (Workers static assets, `web/wrangler.jsonc`), and attach the custom domains `actevidence.tech` and
   `www.actevidence.tech` in the Workers dashboard.
3. Submit the contact form and a scan request on the live site; the notification arrives; the lead is in
   the staff API.
4. GitHub → Actions → **storage-inventory-live** → *Run workflow* (read-only: opens every page, the form and
   the assistant, sends nothing). It fails if the live site stores anything the cookies page does not list,
   for example a Cloudflare edge cookie (`__cf_bm`, `cf_clearance`) from Bot Fight Mode or a challenge. List
   what it measured in `web/src/content/storage-inventory.ts` (the cookies page is built from it) or turn
   the Cloudflare feature off.

## 13a. The AI assistant

The assistant answers from the site's own content through the Anthropic API (docs/ARCHITECTURE.md, "AI
assistant"). It is off until you switch it on, and it can be switched off at any time.

1. Anthropic Console: accept the commercial terms and the data processing addendum; note the contracting
   entity and the API data-retention period for the privacy notice. Create a workspace for the website
   with a **monthly spend limit**, and an API key in it.
2. On the server: put the key in `/etc/actevidence/secrets/anthropic_api_key` (`sudo actevidence-secrets`
   fixes owner and mode), set `CHAT_ENABLED=true` in `actevidence.env` (keep `CHAT_MODEL` and
   `CHAT_DAILY_SPEND_CAP_USD=3` unless you mean to change them), and restart:
   `sudo systemctl restart actevidence`.
3. Check: `curl -s https://api.actevidence.tech/v1/chat/status` shows `"available":true`; ask the assistant
   one question on the live site.
4. **Kill switch:** set `CHAT_ENABLED=false` and restart. The widget then shows the contact form instead.
   The daily spend cap does the same on its own when it is reached (it resets at midnight UTC).
5. Real-model checks: GitHub → Actions → **chat-live** → *Run workflow* (never automatic; costs a few
   cents). It needs the secret `ANTHROPIC_API_KEY_CHAT_EVAL` in the protected environment `chat-live`
   (use a separate key with a small spend limit). Run it after any change to the prompt, the model or the
   site content.
6. Usage and errors (daily counts only; no conversation is stored anywhere):
   `sudo docker exec -it actevidence-postgres-1 psql -U postgres -d actevidence -c 'SELECT * FROM app.chat_usage ORDER BY day DESC LIMIT 14'`.

## Releases and rollbacks

- **Release:** merge to `main`, tag `vX.Y.Z`, take the digests from the `images` run summary, update
  `/etc/actevidence/actevidence.env`, `infra/deploy/sync.sh deploy@actevidence-api` (restarts the stack;
  migrations run first).
- **Rollback:** put the previous digests back and `sudo systemctl restart actevidence`. Migrations are
  forward-only: a release that adds one is rolled back by a new release, not by an older image.
- **Credential or token leak:** revoke the engine credential (staff API) or rotate the staff token
  (`sudo rm /etc/actevidence/secrets/staff_token_sha256 && sudo actevidence-secrets`, restart); rotate a
  database password by editing both files and running `ALTER ROLE … PASSWORD` as the superuser.

## Quarterly restore drill against R2

1. On the laptop, with the server's `pgbackrest.conf` (from the password manager) as `/tmp/pgbr.conf`:
   `docker run --rm -it -v /tmp/pgbr.conf:/etc/pgbackrest/pgbackrest.conf:ro -v drill:/var/lib/postgresql
   --user 70:70 ghcr.io/…/actevidence-postgres@sha256:… sh -c 'mkdir -p -m 0700 /var/lib/postgresql/18/docker && pgbackrest --stanza=actevidence restore'`
2. Start it (`docker run -d --user 70:70 -v drill:/var/lib/postgresql …`), wait for recovery to end, and
   compare row counts with production (`SELECT count(*) FROM app.leads`, …).
3. Delete the volume and `/tmp/pgbr.conf`. Record the date and the result in your notes.

## Launch checklist (in order)

1. [ ] Merge the PRs in order (#2 → #3 → #4 → P4; see the P4 PR) and tag `v1.0.0`; images published.
2. [ ] Password manager ready; DPAs accepted (Hetzner, Cloudflare, Tailscale, GitHub, mailbox.org,
       Anthropic, Healthchecks.io); each processor's legal name and address noted for the privacy notice.
3. [ ] Cloudflare zone added and records checked; Hostinger DNSSEC off; nameservers switched; zone
       active; Cloudflare DNSSEC on and DS at Hostinger; SSL Full (strict).
4. [ ] mailbox.org: domain verified; MX, SPF, DKIM (CNAME) and DMARC (`p=none`) records DNS-only in
       Cloudflare and checked after the nameserver move; hello@ receives; notifications@ sends with SPF,
       DKIM and DMARC passing; app-specific SMTP password stored. DMARC to `p=quarantine` after two clean
       weeks.
5. [ ] R2 bucket (EU) and bucket-scoped token; Turnstile widget.
6. [ ] Tailscale policy with tests; one-off tagged auth key.
7. [ ] Hetzner firewall with no inbound rules; CX23 created with the cloud config (or CAX11).
8. [ ] Server checks from step 6 pass; port 22 closed from the internet.
9. [ ] GHCR login; `sync.sh`; `actevidence.env`; `actevidence-secrets`; staff token stored.
10. [ ] Tunnel created, DNS routed, credentials on the server.
11. [ ] pgbackrest.conf with the passphrase (stored twice); stack healthy; stanza created; first full
        backup taken; `tailscale serve` for the staff listener.
12. [ ] Alerts: Healthchecks.io (host, backup), UptimeRobot; one deliberate failure seen by email.
13. [ ] First restore drill against R2 (quarterly afterwards).
14. [ ] Engine on the laptop: key, credential, `browser.ready` with the sandbox verified; one approved
        scan of a site you own end to end (finding in the review queue, evidence visible to staff).
15. [ ] Every `[TO COMPLETE]` marker resolved (owner's and counsel's; privacy, cookies, terms, legal
        notice), `build:production` passes; site deployed; custom domains attached.
15a. [ ] `storage-inventory-live` passes against the live site; the cookies page lists what it measured.
15b. [ ] AI assistant: Anthropic workspace spend limit set; key in place; `CHAT_ENABLED=true`; `chat-live`
        run and its replies read; kill switch tried once.
16. [ ] Live test: contact form and scan request, notification received, lead and request visible on the
        staff listener; `https://actevidence.tech/.well-known/security.txt` correct.
17. [ ] Enable Dependabot security updates and secret scanning in the repository settings (and GitHub
        Code Security, if you want CodeQL results in the Security tab).
