#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
: "${OIDC_ISSUER:?Set OIDC_ISSUER to the provider issuer URL}"
: "${OIDC_AUDIENCE:?Set OIDC_AUDIENCE to the client ID}"
discovery_url=${OIDC_DISCOVERY_URL:-${OIDC_ISSUER%/}/.well-known/openid-configuration}
directory=$(mktemp -d)
trap 'rm -rf "$directory"' EXIT

curl --fail --silent --show-error --max-time 15 "$discovery_url" > "$directory/discovery.json"
issuer=$(jq -er '.issuer' "$directory/discovery.json")
[[ "$issuer" == "$OIDC_ISSUER" ]] || { echo "Discovery issuer does not match OIDC_ISSUER" >&2; exit 1; }
jwks_url=$(jq -er '.jwks_uri | select(startswith("https://"))' "$directory/discovery.json")
curl --fail --silent --show-error --max-time 15 "$jwks_url" > "$directory/jwks.json"
jq -e '[.keys[] | select(.kty == "RSA" and (.alg == null or .alg == "RS256"))] | length > 0'   "$directory/jwks.json" >/dev/null
jq -n --arg issuer "$issuer" --arg audience "$OIDC_AUDIENCE"   --slurpfile jwks "$directory/jwks.json"   '{oidc: {issuer: $issuer, audience: $audience, jwks: $jwks[0]}}' > "$directory/oidc.json"
mv "$directory/oidc.json" "${OIDC_VALUES_FILE:-deploy/oidc.local.json}"
echo "OIDC public keys saved. Run scripts/deploy.sh to update services."
