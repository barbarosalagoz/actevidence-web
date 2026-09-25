#!/usr/bin/env bash
# Checks the server's host configuration in a throwaway Ubuntu 24.04 container, with the real tools:
# nft (firewall syntax), sshd -t/-T (effective SSH policy), fail2ban, systemd-analyze (units), cloud-init
# schema, and that cloud-init.yaml is generated from host/. CI job deploy-config; also runs locally.
set -euo pipefail
cd "$(dirname "$0")/server"
./build-cloud-init.py --check
# 30-day log retention (privacy notice): every log goes to journald, which is capped; cleanup runs daily.
python3 - <<'PY'
import json, re, sys, yaml
bad = []
daemon = json.load(open("host/etc/docker/daemon.json"))
if daemon.get("log-driver") != "journald":
    bad.append("docker daemon.json: log-driver must be journald")
compose = yaml.safe_load(open("compose.yml"))
for name, svc in compose["services"].items():
    driver = (svc.get("logging") or {}).get("driver", "journald")
    if driver != "journald":
        bad.append(f"compose.yml service {name}: logging driver {driver}, not journald")
script = open("host/usr/local/sbin/actevidence-log-retention").read()
if 'DAYS=30' not in script or '--vacuum-time="${DAYS}d"' not in script:
    bad.append("actevidence-log-retention must vacuum the journal to 30 days")
timer = open("host/etc/systemd/system/actevidence-log-retention.timer").read()
if not re.search(r"^OnCalendar=\S+ \S+", timer, re.M) or "Persistent=true" not in timer:
    bad.append("actevidence-log-retention.timer must run daily and catch up after downtime")
bootstrap = open("host/usr/local/sbin/actevidence-bootstrap").read()
if "actevidence-log-retention.timer" not in bootstrap:
    bad.append("bootstrap does not enable actevidence-log-retention.timer")
if "purge -y -q rsyslog" not in bootstrap:
    bad.append("bootstrap does not remove rsyslog (text logs outside the 30-day cap)")
if "SYSTEMD-JOURNAL" not in open("host/etc/fail2ban/fail2ban.d/actevidence.local").read():
    bad.append("fail2ban must log to the journal")
for b in bad:
    print(f"FAIL: {b}", file=sys.stderr)
sys.exit(1 if bad else 0)
PY
echo "ok: log retention wiring (docker, compose, fail2ban, timer, bootstrap)"
docker run --rm --cap-add NET_ADMIN -v "$PWD:/srv:ro" docker.io/library/ubuntu:24.04@sha256:008173c23f95b170204355c12626cb5a965d779a7e1283b09e9cffbb1bf33ca3 bash -euc '
  export DEBIAN_FRONTEND=noninteractive
  apt-get update -qq >/dev/null
  apt-get install -y -qq nftables openssh-server fail2ban systemd cloud-init python3 >/dev/null 2>&1
  h=/srv/host
  nft -c -f $h/etc/nftables.conf && echo "ok: nftables syntax"
  mkdir -p /run/sshd && ssh-keygen -A >/dev/null
  cp $h/etc/ssh/sshd_config.d/10-actevidence.conf /etc/ssh/sshd_config.d/
  sshd -t
  eff=$(sshd -T)
  for want in "permitrootlogin no" "passwordauthentication no" "kbdinteractiveauthentication no" \
              "allowusers deploy" "authenticationmethods publickey" "allowtcpforwarding no"; do
    grep -qx "$want" <<<"$eff" || { echo "FAIL: sshd effective config lacks: $want" >&2; exit 1; }
  done
  echo "ok: sshd effective policy (key-only, no root, deploy user only)"
  cp $h/etc/fail2ban/jail.d/sshd.local /etc/fail2ban/jail.d/
  cp $h/etc/fail2ban/fail2ban.d/actevidence.local /etc/fail2ban/fail2ban.d/
  fail2ban-client -t >/dev/null && echo "ok: fail2ban configuration"
  cp $h/etc/systemd/system/* /etc/systemd/system/
  install -m 0755 $h/usr/local/sbin/* /usr/local/sbin/
  touch /usr/bin/docker && chmod +x /usr/bin/docker
  systemd-analyze verify /etc/systemd/system/actevidence*.service /etc/systemd/system/actevidence*.timer 2>&1 \
    | grep -v "Failed to prepare filename\|docker.service\|not found\|systemd-analyze" | { ! grep .; }
  echo "ok: systemd units"
  python3 -c "import json; json.load(open(\"$h/etc/docker/daemon.json\"))" && echo "ok: docker daemon.json"
  mkdir -p /etc/systemd/journald.conf.d && cp $h/etc/systemd/journald.conf.d/* /etc/systemd/journald.conf.d/
  journald=$(systemd-analyze cat-config systemd/journald.conf)
  for want in Storage=persistent MaxRetentionSec=30day MaxFileSec=1day; do
    grep -qx "$want" <<<"$journald" || { echo "FAIL: effective journald.conf lacks $want" >&2; exit 1; }
  done
  echo "ok: journald keeps 30 days at most (effective configuration)"
  cloud-init schema -c /srv/cloud-init.yaml >/dev/null && echo "ok: cloud-init schema"
'
