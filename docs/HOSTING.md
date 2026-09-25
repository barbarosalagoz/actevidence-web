# Hosting

**Status:** approved topology. Nothing has been provisioned yet. P4 adds deploy configuration, runbooks and the backup restore drill.

**Budget:** about €6 per month. Security must stay at least as strong as the approved plan.

## Topology

| Piece | Where | Exposure |
|---|---|---|
| Static website | Cloudflare static assets (Workers free tier) | Public, via Cloudflare CDN |
| Rust API | Hetzner Cloud CX23 (Germany or Finland), docker compose | Only via Cloudflare Tunnel (`api.actevidence.tech`). No open inbound ports |
| Staff endpoints | Same API process, separate listener | Only on the tailnet (Tailscale) |
| PostgreSQL 18 | Same server, private docker network | Not published. API and backup only, TLS |
| Backups | pgBackRest to Cloudflare R2 | Encrypted on the server before upload |
| ActEvidence Engine | Your machine (WSL2 or Linux), docker compose | Outbound only: to the API through Cloudflare, and to scan targets through the egress proxy |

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

**Not included:** the domain renewal at Hostinger (billed yearly), and Hetzner's backup add-on (+20%, €1.10). We don't use the add-on: database backups go to R2, and the server is rebuilt from `infra/`.

**IPv4:** Hetzner allows IPv6-only servers (saving €0.50), but GitHub Container Registry has no IPv6 endpoint, so image pulls would fail. We keep IPv4 for outbound traffic only; the firewall allows no inbound connections on it.

**R2 limits:** pgBackRest pushes compressed 16 MB WAL segments plus a weekly full and daily differentials. At our data size (well under 1 GB) this stays far inside 10 GB-month and 1M class A operations. Beyond the free tier, Standard storage is billed per GB-month; we'll check usage monthly.

## Server baseline (P4 runbook)

- **OS:** Ubuntu LTS, minimal. Automatic security updates via `unattended-upgrades`, rebooting in a fixed window.
- **Inbound:** a Hetzner Cloud Firewall with **no inbound rules**, plus host `nftables`/`ufw` default-deny inbound. The only exception is the `tailscale0` interface.
- **SSH:** reachable only over Tailscale. OpenSSH listens on the tailnet address only, key-only (`PasswordAuthentication no`, `KbdInteractiveAuthentication no`), `PermitRootLogin no`, and a named sudo user. Tailscale ACLs restrict which devices may connect to port 22.
- **Brute-force protection:** fail2ban (sshd jail). Defence in depth, since SSH is not public.
- **Public traffic:** `cloudflared` runs as a container with an outbound-only tunnel. Only `api.actevidence.tech` is routed to the API's public listener; the staff listener is never routed.
- **Alerts:** an external uptime check on `https://api.actevidence.tech/healthz`, a disk-usage check at 80% and a backup-freshness check. These push to a free heartbeat or monitoring service (to choose in P4) and alert by email.
- **Docker:** rootless where supported, `no-new-privileges`, read-only root filesystems, dropped capabilities, and resource limits for every service.

## PostgreSQL

- **Network:** bound only to the private docker network, which is `internal: true` and has no route out. The port is never published on the host.
- **TLS:** on, with a server certificate from a private CA created at deploy time. Clients use `sslmode=verify-full`.
- **Roles:** separate `migrator`, `api_role` and `backup_role`, with least privilege. The engine has no database role.
- **Data retention:** see `docs/SECURITY.md` for the retention periods.

## Backups (pgBackRest to Cloudflare R2)

- **Encryption:** client-side, `repo1-cipher-type=aes-256-cbc`. The passphrase is stored on the server in a root-only file, and **also offline** (a password manager). Without it the backups cannot be restored.
- **Schedule:** continuous WAL archiving, a weekly full backup and daily differentials. Retention: 4 full backups (about 4 weeks of point-in-time recovery).
- **R2 access:** a bucket-scoped API token that can read and write this bucket only. Lifecycle rules are off, so pgBackRest owns expiry.
- **Restore drill:** `infra/backup/restore-drill.sh` runs in CI with docker compose, using MinIO as a local S3 stand-in. It:
  1. seeds data;
  2. takes a full backup and archives WAL;
  3. writes more rows;
  4. restores to a fresh container at a point in time;
  5. checks row counts and that the pre-target rows exist;
  6. checks that files in the repository are encrypted (no plaintext table contents).

  The same script is documented for a manual drill against R2, once a quarter.

## Engine on your machine (launch)

- **Containers:** `infra/compose.engine.yml` runs three (built in P3; docs/ARCHITECTURE.md, "Engine"):
  - `engine-worker`: on the `browser` network plus `edge`, used only for its outbound HTTPS to the API.
  - `browser`: Chromium with its own sandbox, non-root, read-only, tmpfs for `/tmp`, `cap_drop: ALL`, `no-new-privileges`, `infra/engine/seccomp-chromium.json`, CPU/memory/PID limits. It sits on the `browser` network, which is `internal: true`: its only reachable service is the egress proxy. It refuses to start if its renderers are not sandboxed.
  - `egress-proxy`: SSRF protection. It resolves and pins DNS per connection, blocks private, loopback, link-local, CGNAT, multicast, reserved and cloud-metadata ranges (IPv4 and IPv6) and internal names, allows only ports 80 and 443, checks every connection (so every redirect and subresource), and caps connection time, idle time and response size. It is the only container on the `egress` network, which has a route out.
- **Start it:** `ENGINE_API_BASE=https://api.actevidence.tech ENGINE_SECRETS=/path/outside/the/repo docker compose -f infra/compose.engine.yml up -d --build --wait`. `ENGINE_SECRETS` holds three files: `engine_key`, `engine_credential_id` and `browser_ws_path` (a random string of at least 24 URL-safe characters: the browser serves only on that path).
- **Credentials:** create the key on the engine machine with `docker run --rm --user "$(id -u):$(id -g)" -v "$ENGINE_SECRETS:/out" actevidence-engine:local keygen --out /out/engine_key`, register the printed public key with `POST /staff/v1/engine-credentials` (tailnet), and save the returned id as `engine_credential_id`. The key file is `0600`; the worker runs as uid 65532, so `chown 65532` the file (or run the worker as your own uid with `user:`). Only the public key leaves the machine. Tokens are minted per request; see `docs/ARCHITECTURE.md`.
- **Host requirements:** Docker with BuildKit (the `docker-buildx` package on Ubuntu and Mint, for multi-arch builds), and unprivileged user namespaces for the browser container's sandbox. Inside containers this works under Docker's default AppArmor profile; check the browser container's log for `"event":"browser.ready"` with `"ok":true`.
- **Inbound:** nothing listens for inbound connections on your machine.
- **When it runs:** only while your machine is on. Approved jobs wait in the queue until a worker claims them, and nothing times out for the requester because releases are manual anyway.

## Moving the engine to the server later

Configuration only, once more capacity is needed:

1. **Resize:** CX23 to **CX33** (4 vCPU, 8 GB, €8.49). The monthly total becomes **€8.99**. Chromium needs about 2 GB while scanning.
2. **Start it on the server:** enable the `engine` compose profile there. The same `browser`/`egress-proxy` isolation applies, and the browser network still has no route to the database network.
3. **Point it at the API:** set `ENGINE_API_BASE` to the internal API address. Register a new engine credential and revoke the laptop one.
4. **Update the documentation:** threat-model boundary B6 in `docs/SECURITY.md` moves from your machine to the server. Add an explicit rule that the engine networks cannot reach the database network, and a CI test for it.
