#!/usr/bin/env bash
# Checks the server's host configuration in a throwaway Ubuntu 24.04 container, with the real tools:
# nft (firewall syntax), sshd -t/-T (effective SSH policy), fail2ban, systemd-analyze (units), cloud-init
# schema, and that cloud-init.yaml is generated from host/. CI job deploy-config; also runs locally.
set -euo pipefail
cd "$(dirname "$0")/server"
./build-cloud-init.py --check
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
  fail2ban-client -t >/dev/null && echo "ok: fail2ban configuration"
  cp $h/etc/systemd/system/* /etc/systemd/system/
  install -m 0755 $h/usr/local/sbin/* /usr/local/sbin/
  touch /usr/bin/docker && chmod +x /usr/bin/docker
  systemd-analyze verify /etc/systemd/system/actevidence*.service /etc/systemd/system/actevidence*.timer 2>&1 \
    | grep -v "Failed to prepare filename\|docker.service\|not found\|systemd-analyze" | { ! grep .; }
  echo "ok: systemd units"
  python3 -c "import json; json.load(open(\"$h/etc/docker/daemon.json\"))" && echo "ok: docker daemon.json"
  cloud-init schema -c /srv/cloud-init.yaml >/dev/null && echo "ok: cloud-init schema"
'
