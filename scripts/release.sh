#!/usr/bin/env bash
# Ship the current src/ to installed apps: build, zip, upload to R2, then point version.json at it.
# Usage: scripts/release.sh "what changed"   (notes optional; shown in the app's "Update ready" toast)
# Needs Cloudflare API access (CLOUDFLARE_API_TOKEN, or a proxy that injects it) and CLOUDFLARE_ACCOUNT_ID.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${CLOUDFLARE_ACCOUNT_ID:?set CLOUDFLARE_ACCOUNT_ID}"
API="https://api.cloudflare.com/client/v4/accounts/$CLOUDFLARE_ACCOUNT_ID/r2/buckets/calorie-tracker-updates/objects"
AUTH=(); [ -n "${CLOUDFLARE_API_TOKEN:-}" ] && AUTH=(-H "Authorization: Bearer $CLOUDFLARE_API_TOKEN")
V="$(date -u +%Y.%m.%d-%H%M%S)"
BUNDLE_VERSION="$V" npx vite build
ZIP="$(mktemp -d)/$V.zip"; (cd dist && zip -qr "$ZIP" .)
curl -sf -X PUT "${AUTH[@]}" -H "content-type: application/zip" --data-binary "@$ZIP" "$API/bundles/$V.zip" >/dev/null
NOTES="${1:-}" python3 -c 'import json,os,sys; v=sys.argv[1]; n=os.environ["NOTES"]; print(json.dumps({"version":v,"url":f"bundles/{v}.zip",**({"notes":n} if n else {})}))' "$V" > "$ZIP.json"
# The manifest goes last, so a phone never sees a version whose zip isn't there yet.
curl -sf -X PUT "${AUTH[@]}" -H "content-type: application/json" --data-binary "@$ZIP.json" "$API/version.json" >/dev/null
echo "Released $V"
