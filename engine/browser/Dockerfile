# syntax=docker/dockerfile:1
# Sandboxed Chromium, served over the Playwright protocol (launch-server.mjs). Multi-arch (amd64, arm64).
# Build context: engine/browser. The image carries no secrets and no engine code.
FROM mcr.microsoft.com/playwright:v1.63.0-noble@sha256:eff16c30e6f3f4af0a03fa4b706120d5e9b0891c344a27d64559aff5900a4a27
# Only Chromium is used. GStreamer's "bad" plugins serve WebKit's media stack, and carry an unfixed
# H.265 parser vulnerability (CVE-2025-3887): remove them rather than ship them.
# OpenSSL: this base (built 4 Sep 2026) predates Ubuntu's fix for CVE-2026-84782 (USN-8847-1), so upgrade
# to exactly the fixed version; every build installs the same packages. TEMPORARY (docs/SECURITY.md): when
# a Playwright image built with OpenSSL >= 3.0.13-0ubuntu3.16 ships, pin that digest and drop this upgrade.
RUN apt-get remove -y --purge gstreamer1.0-plugins-bad libgstreamer-plugins-bad1.0-0 >/dev/null \
 && apt-get update >/dev/null \
 && apt-get install -y --only-upgrade --no-install-recommends \
      openssl=3.0.13-0ubuntu3.16 libssl3t64=3.0.13-0ubuntu3.16 >/dev/null \
 && apt-get autoremove -y --purge >/dev/null && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
# Install, then remove the package managers: nothing at runtime needs npm, npx, corepack or yarn (and
# their bundled dependencies are where the base image's known vulnerabilities are).
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund && npm cache clean --force \
 && rm -rf /usr/lib/node_modules/npm /usr/lib/node_modules/corepack /usr/lib/node_modules/yarn \
      /usr/bin/npm /usr/bin/npx /usr/bin/corepack /usr/bin/yarn /usr/bin/yarnpkg /tmp/* /root/.npm
COPY launch-server.mjs ./
ENV HOME=/tmp \
    NODE_ENV=production \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright
# pwuser (1001) from the base image. Chromium's sandbox needs no setuid helper: it uses user
# namespaces, allowed by infra/engine/seccomp-chromium.json with every capability dropped.
USER 1001:1001
EXPOSE 3000
HEALTHCHECK --interval=10s --timeout=3s --retries=12 CMD ["test", "-f", "/tmp/ready"]
CMD ["node", "launch-server.mjs"]
