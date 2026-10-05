# Hosting

**Status:** in production since 4 October 2026. The server `actevidence-api` (CX23, Falkenstein, Ubuntu
26.04.1) runs release v1.0.1 behind the Cloudflare Tunnel at `api.actevidence.tech`; the staff listener is on
the tailnet; pgBackRest archives WAL to R2 and took its first full backup the same day; the host and backup
checks report to Healthchecks.io and UptimeRobot watches the public health endpoint; the engine runs on the
workstation `odeux` (engine 0.2.0 since 5 October 2026; the website names the version in service). The first restore drill against R2 passed on 4 October 2026. [DEPLOY.md](DEPLOY.md) is
the runbook, with the launch checklist and its dates; what is still open (public forms, legal pages, the
SMTP relay) is listed there and in [SECURITY.md](SECURITY.md) §8.

**Budget:** about €6 per month. Security must stay at least as strong as the approved plan.

## Topology

| Piece | Where | Exposure |
|---|---|---|
| Static website | Cloudflare static assets (Workers free tier) | Public, via Cloudflare CDN |
| Rust API | Hetzner Cloud CX23 (Falkenstein, Germany), docker compose | Only via Cloudflare Tunnel (`api.actevidence.tech`). No open inbound ports |
| Staff endpoints | Same API process, separate listener | Only on the tailnet (Tailscale) |
| PostgreSQL 18 | Same server, private docker network | Not published. API and backup only, TLS |
| Backups | pgBackRest to Cloudflare R2 | Encrypted on the server before upload |
| ActEvidence Engine | Your workstation (`odeux`, Linux), docker compose | Outbound only: to the API through Cloudflare, and to scan targets through the egress proxy |

**Fallback server:** CAX11 (Arm) if the CX23 is out of stock. All images are built multi-arch (amd64 + arm64).

## Monthly cost (EUR, excl. VAT; checked 24–25 Sep 2026)

| Item | Price | Source |
|---|---|---|
| Hetzner CX23: 2 vCPU, 4 GB RAM, 40 GB SSD | €5.49 | Hetzner price-adjustment table, effective 15 Jun 2026 |
| Primary IPv4 | €0.50 | Hetzner Cloud docs |
| Cloudflare: DNS, CDN, static assets, Tunnel, Turnstile | €0 | Free plan |
| Cloudflare R2: 10 GB-month, 1M class A / 10M class B ops, free egress | €0 | R2 pricing (free tier, Standard storage only) |
| Tailscale Personal | €0 | Free plan |
| **Total** | **€5.99** | |

**Fallback CAX11:** €5.99 + €0.50 = **€6.49**.

**Not included:** the domain renewal at Hostinger (billed yearly). Hetzner's backup add-on (+20%, €1.10) is on for the first three months (decided 4 October 2026) and goes off once a restore from R2 has been exercised for real: database backups go to R2, and the server is rebuilt from `infra/`.

**IPv4:** Hetzner allows IPv6-only servers (saving €0.50), but GitHub Container Registry has no IPv6 endpoint, so image pulls would fail. We keep IPv4 for outbound traffic only; the firewall allows no inbound connections on it.

**R2 limits:** pgBackRest pushes compressed 16 MB WAL segments plus a weekly full and daily differentials. At our data size (well under 1 GB) this stays far inside 10 GB-month and 1M class A operations. Beyond the free tier, Standard storage is billed per GB-month; we'll check usage monthly.

## Server baseline (P4, `infra/deploy/server/`)

The whole host configuration is in `infra/deploy/server/host/` and is generated into `cloud-init.yaml`
(pasted into Hetzner at creation). CI checks it in an Ubuntu 26.04 container (`deploy.yml`). Step-by-step
runbook: [DEPLOY.md](DEPLOY.md).

- **OS:** Ubuntu 26.04 LTS (the server was created on 26.04.1 on 4 October 2026; the bootstrap derives the release codename at runtime, and the Docker and Tailscale repositories serve it). `unattended-upgrades` installs security updates (Ubuntu, Docker, Tailscale) daily and reboots at 04:30 UTC when needed; containers come back on their own.
- **Inbound:** a Hetzner Cloud Firewall with **no inbound rules**, plus host `nftables` default-deny inbound (`/etc/nftables.conf`). Accepted: loopback, the `tailscale0` interface, replies to our own connections, and the ICMP types that path MTU discovery and IPv6 need. `ufw` is removed, so there is one firewall.
- **SSH:** key-only (`AuthenticationMethods publickey`), `PermitRootLogin no`, `AllowUsers deploy`, no forwarding. Port 22 is reachable only on `tailscale0`; Tailscale ACLs decide which of your devices may connect. The `deploy` user has no password and uses `sudo` without one: the key, the tailnet and the ACL are the gate.
- **Brute-force protection:** fail2ban (sshd jail, systemd backend, incremental bans). Defence in depth, since SSH is not public.
- **Public traffic:** `cloudflared` runs as a container with an outbound-only, locally managed tunnel. Its ingress (`infra/deploy/server/cloudflared.yml`) routes only `api.actevidence.tech` to the API's public listener. The staff listener is never routed, and it answers 404 to anything carrying Cloudflare's headers.
- **Staff listener:** published on `127.0.0.1:8081` only; `tailscale serve --tcp 8081` makes it reachable on the tailnet.
- **Alerts:** `actevidence-host-checks` runs every 10 minutes (disk at 80% on `/` and `/var/lib/docker`, container health, API readiness, newest backup under 30 hours, a pending reboot) and pings a Healthchecks.io check; backups ping a second one. A failure or a missed ping emails you. An external uptime monitor (UptimeRobot, free) checks `https://api.actevidence.tech/healthz` through Cloudflare every 5 minutes.
- **Docker:** Docker Engine from Docker's repository (with the compose and buildx plugins), `live-restore`, `no-new-privileges` by default, `icc` off, log rotation. Every service is read-only (except PostgreSQL's data), drops all capabilities and has memory and PID limits. Rootful: rootless Docker is not used (see SECURITY.md, known gaps).

## PostgreSQL

- **Network:** on the `db` network, which is `internal: true`, and on a `backup` network whose only use is pgBackRest's HTTPS to R2. The port is never published on the host.
- **Image:** `infra/postgres/Dockerfile`: the official PostgreSQL 18 image plus pgBackRest, running as the `postgres` user from the start (no root step, no gosu).
- **TLS:** on, TLS 1.3 minimum, with a server certificate from a private CA created at first start. Clients use `sslmode=verify-full`.
- **Roles:** `ae_migrator`, `ae_api_public`, `ae_api_staff`, `ae_maintenance` and `ae_api_engine`, each with least privilege (docs/ARCHITECTURE.md). The engine itself has no database access.
- **Data retention:** see `docs/SECURITY.md` for the retention periods.

## Backups (pgBackRest to Cloudflare R2)

- **Encryption:** client-side, `repo1-cipher-type=aes-256-cbc`: R2 only ever stores ciphertext. The passphrase is in the server's `pgbackrest.conf` (a 0600 secret file) and **also offline** in a password manager. Without it the backups cannot be restored.
- **Schedule:** continuous WAL archiving (`archive_timeout` 5 minutes), a weekly full backup (Sunday 02:30 UTC) and daily differentials (Monday to Saturday). Retention: 4 full backups (about 4 weeks of point-in-time recovery).
- **R2 access:** an R2 API token with Object Read & Write on this bucket only. Lifecycle rules are off, so pgBackRest owns expiry.
- **Restore drill (CI, weekly and on every change):** `infra/backup/restore-drill.sh` runs the production PostgreSQL + pgBackRest image against versitygw, a TLS S3 service standing in for R2 with the same settings (region `auto`, path-style, certificate verified). It:
  1. seeds data, takes a full backup and archives WAL;
  2. writes more rows, takes a differential backup, writes more, notes a target time, writes more;
  3. restores a fresh server to the target time and checks that exactly the rows up to it exist;
  4. searches every repository file for a plaintext marker from the table (none may contain it), checks the cipher, and checks that a wrong passphrase cannot read the repository.

  The quarterly manual drill, `infra/backup/restore-drill-r2.sh`, restores the latest real backup from R2
  on the workstation and compares table counts with production (DEPLOY.md, "Quarterly restore drill against
  R2"). First run: 4 October 2026, passed.

## Engine on your machine (launch)

- **Containers:** `infra/compose.engine.yml` runs three (built in P3; docs/ARCHITECTURE.md, "Engine"):
  - `engine-worker`: on the `browser` network plus `edge`, used only for its outbound HTTPS to the API.
  - `browser`: Chromium with its own sandbox, non-root, read-only, tmpfs for `/tmp`, `cap_drop: ALL`, `no-new-privileges`, `infra/engine/seccomp-chromium.json`, CPU/memory/PID limits. It sits on the `browser` network, which is `internal: true`: its only reachable service is the egress proxy. It refuses to start if its renderers are not sandboxed.
  - `egress-proxy`: SSRF protection. It resolves and pins DNS per connection, blocks private, loopback, link-local, CGNAT, multicast, reserved and cloud-metadata ranges (IPv4 and IPv6) and internal names, allows only ports 80 and 443, checks every connection (so every redirect and subresource), and caps connection time, idle time and response size. It is the only container on the `egress` network, which has a route out.
- **Start it:** `ENGINE_API_BASE=https://api.actevidence.tech ENGINE_SECRETS=/path/outside/the/repo docker compose -f infra/compose.engine.yml up -d --build --wait`. `ENGINE_SECRETS` holds three files: `engine_key`, `engine_credential_id` and `browser_ws_path` (a random string of at least 24 URL-safe characters: the browser serves only on that path).
- **Credentials:** create the key on the engine machine with `docker run --rm --user "$(id -u):$(id -g)" -v "$ENGINE_SECRETS:/out" actevidence-engine:local keygen --out /out/engine_key`, register the printed public key with `POST /staff/v1/engine-credentials` (tailnet), and save the returned id as `engine_credential_id`. The `public-key` command prints the public key of an existing key file again; it must run as the uid that owns the file (`--user`). Only the public key leaves the machine. Tokens are minted per request; see `docs/ARCHITECTURE.md`.
- **File modes:** the secrets directory is `0700`. `engine_key` is `0600` and owned by uid 65532 (the worker's user; `chown 65532` it after keygen). `engine_credential_id` and `browser_ws_path` are `0644`: the browser container runs as uid 1001 and the worker as 65532, and both read `browser_ws_path`. Docker mounts the files from the `0700` directory as root, so the directory mode does not get in the way. The workstation's credential (label `odeux`) expires on **2 January 2027**; rotate before then (DEPLOY.md, "Dates to keep").
- **Host requirements:** Docker with BuildKit (the `docker-buildx` package on Ubuntu and Mint, for multi-arch builds), and unprivileged user namespaces for the browser container's sandbox. Inside containers this works under Docker's default AppArmor profile; check the browser container's log for `"event":"browser.ready"` with `"ok":true`.
- **Inbound:** nothing listens for inbound connections on your machine.
- **When it runs:** only while your machine is on. Approved jobs wait in the queue until a worker claims them, and nothing times out for the requester because releases are manual anyway.

## Moving the engine to the server later

Configuration only, once more capacity is needed:

1. **Resize:** CX23 to **CX33** (4 vCPU, 8 GB, €8.49). The monthly total becomes **€8.99**. Chromium needs about 2 GB while scanning.
2. **Start it on the server:** enable the `engine` compose profile there. The same `browser`/`egress-proxy` isolation applies, and the browser network still has no route to the database network.
3. **Point it at the API:** set `ENGINE_API_BASE` to the internal API address. Register a new engine credential and revoke the workstation one.
4. **Update the documentation:** threat-model boundary B6 in `docs/SECURITY.md` moves from your machine to the server. Add an explicit rule that the engine networks cannot reach the database network, and a CI test for it.
