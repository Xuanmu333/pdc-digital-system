#!/bin/bash
# Stage a source release with no traffic, or validate the current service without changing it.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"
service=pdc-program-management
region=asia-east1

cloud() {
  # Ignore inherited access tokens, alternate credential files and the active legacy config.
  env -i HOME="$HOME" PATH="$PATH" "$ROOT/../.tools/bin/gcloud" \
    --configuration=pdc-keyless --account=yuanyl10@motorola.com \
    --project=pdc-digital-system --quiet --no-log-http "$@"
}

if [[ $# -gt 1 || (${1:-} != "" && ${1:-} != "--verify") ]]; then
  echo "Usage: bash scripts/deploy.sh [--verify]" >&2
  exit 2
fi
overrides=$(cloud config list --format='value(auth.credential_file_override,auth.access_token_file,auth.impersonate_service_account)')
if [[ -n "${overrides//[[:space:]]/}" ]]; then
  echo "Refusing deployment: pdc-keyless has a credential override." >&2
  exit 1
fi

if [[ ${1:-} == --verify ]]; then
  # Pipe the live specification in memory: never print it or save secrets to disk.
  cloud run services describe "$service" --region="$region" --format=export |
    cloud run services replace /dev/stdin --region="$region" --dry-run >/dev/null
  echo "Cloud Run accepted the existing configuration (dry run). No release or traffic change."
else
  # Update the existing service only; do not change sharing, runtime identity or environment.
  cloud run services describe "$service" --region="$region" --format='value(metadata.name)' >/dev/null
  cloud run deploy "$service" --source=. --region="$region" --no-traffic
  echo "Revision staged without traffic. Review before promoting."
fi
