#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."
: "${BASE_URL:?Set BASE_URL to the Ingress URL}"
: "${OIDC_TOKEN_URL:?Set OIDC_TOKEN_URL to the provider token endpoint}"
: "${OIDC_CLIENT_ID:?Set OIDC_CLIENT_ID}"
: "${OIDC_CLIENT_SECRET:?Set OIDC_CLIENT_SECRET}"
: "${OIDC_TEST_USERNAME:?Set OIDC_TEST_USERNAME}"
: "${OIDC_TEST_PASSWORD:?Set OIDC_TEST_PASSWORD to the user App Password}"

export TZ=UTC
umask 077
directory=$(mktemp -d)
trap 'rm -rf "$directory"' EXIT
# Read credentials from the environment so they do not appear in process arguments.
jq -n '{
  name: "Library System v4 OAuth2",
  values: [
    {key: "serviceUrl", value: env.BASE_URL, enabled: true},
    {key: "tokenEndpoint", value: env.OIDC_TOKEN_URL, enabled: true},
    {key: "clientId", value: env.OIDC_CLIENT_ID, enabled: true},
    {key: "clientSecret", value: env.OIDC_CLIENT_SECRET, enabled: true},
    {key: "username", value: env.OIDC_TEST_USERNAME, enabled: true},
    {key: "password", value: env.OIDC_TEST_PASSWORD, enabled: true}
  ]
}' > "$directory/environment.json"

# Adapt the provider URL and OAuth parameter names while preserving the template assertions.
jq '
  .item[0].item[0].request.url = {
    raw: "{{tokenEndpoint}}", host: ["{{tokenEndpoint}}"]
  }
  | .item[0].item[0].request.body.urlencoded |= map(
    if .key == "clientId" then .key = "client_id"
    elif .key == "clientSecret" then .key = "client_secret"
    elif .key == "scope" then .value = "openid profile email"
    else . end
  )
' v4/postman/collection.json > "$directory/collection.json"

newman run "$directory/collection.json"   --environment "$directory/environment.json"   --bail --timeout-request 15000 --delay-request 100
