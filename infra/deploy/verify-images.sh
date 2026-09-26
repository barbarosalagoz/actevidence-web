#!/usr/bin/env bash
# Verifies the Sigstore (cosign, keyless) signature of every *_IMAGE in an environment file before the
# images are pulled. Each image must be pinned by digest and signed by this repository's images.yml
# workflow on a v* release tag, with GitHub's OIDC issuer. Exits non-zero on the first problem.
#
#   infra/deploy/verify-images.sh <env file>        # e.g. a copy of /etc/actevidence/actevidence.env
#   infra/deploy/verify-images.sh -                 # read KEY=VALUE lines from stdin
#
# VERIFY_IDENTITY_REGEXP and VERIFY_EXTRA_ARGS override the expected signer and pass extra cosign flags;
# they exist only for the CI signing check (.github/workflows/signing-check.yml).
set -euo pipefail

source_file=${1:?usage: verify-images.sh <env file | ->}
repo=${VERIFY_REPOSITORY:-barbarosalagoz/actevidence-web}
issuer=https://token.actions.githubusercontent.com
identity=${VERIFY_IDENTITY_REGEXP:-"^https://github\.com/${repo//./\\.}/\.github/workflows/images\.yml@refs/tags/v[0-9]+\.[0-9]+\.[0-9]+$"}
read -r -a extra <<< "${VERIFY_EXTRA_ARGS:-}"

command -v cosign >/dev/null || { echo "cosign is not installed (https://docs.sigstore.dev/cosign/system_config/installation/)" >&2; exit 2; }

if [ "$source_file" = "-" ]; then lines=$(cat); else lines=$(cat -- "$source_file"); fi
mapfile -t images < <(grep -E '^[A-Z0-9_]+_IMAGE=' <<<"$lines" | sed -E 's/^[A-Z0-9_]+_IMAGE=//; s/^"(.*)"$/\1/' || true)
[ "${#images[@]}" -gt 0 ] || { echo "no *_IMAGE entries found" >&2; exit 1; }

for image in "${images[@]}"; do
  if [[ ! $image =~ @sha256:[0-9a-f]{64}$ ]]; then
    echo "refusing $image: not pinned by digest" >&2
    exit 1
  fi
  echo "verifying $image"
  cosign verify "${extra[@]}" "$image" \
    --certificate-oidc-issuer "$issuer" \
    --certificate-identity-regexp "$identity" > /dev/null
done
echo "all ${#images[@]} image signature(s) verified"
