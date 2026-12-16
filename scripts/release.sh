#!/usr/bin/env bash
# Ship the current src/ to the installed jaskFit app: build, zip, upload to R2 under jaskfit/, then point
# jaskfit/version.json at it. The app checks on launch and on resume and offers a restart into the new bundle.
# Usage: scripts/release.sh "what changed"   (notes optional; shown in the app's "Update ready" toast)
# Uses the logged-in wrangler. The bucket's root version.json belongs to the old Calorie tracker app: never write it.
set -euo pipefail
cd "$(dirname "$0")/.."
B=calorie-tracker-updates/jaskfit
V="$(date -u +%Y.%m.%d-%H%M%S)"
BUNDLE_VERSION="$V" node --max-old-space-size=4096 node_modules/.bin/vite build
T="$(mktemp -d)"; (cd dist && zip -qr "$T/$V.zip" .)
wrangler r2 object put "$B/bundles/$V.zip" --file "$T/$V.zip" --content-type application/zip --remote >/dev/null
NOTES="${1:-}" python3 -c 'import json,os,sys; v=sys.argv[1]; n=os.environ["NOTES"]; print(json.dumps({"version":v,"url":f"bundles/{v}.zip",**({"notes":n} if n else {})}))' "$V" > "$T/version.json"
# The manifest goes last, so a phone never sees a version whose zip isn't there yet.
wrangler r2 object put "$B/version.json" --file "$T/version.json" --content-type application/json --cache-control no-store --remote >/dev/null
echo "Released $V"
