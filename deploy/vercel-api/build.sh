#!/usr/bin/env bash
# Builds the OLD address https://freelance-market-api.vercel.app as static files only (no server, no secrets):
# widget.js (talking to the Cloud Run API), its fonts and the test pages. /api/* is forwarded to Cloud Run (vercel.json).
# Usage: bash deploy/vercel-api/build.sh && cd deploy/vercel-api && npx vercel deploy --prod --yes
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
api="https://fmrc-api-821979363350.asia-northeast1.run.app"
rm -rf "$here/public" && mkdir -p "$here/public"
cp "$here/../../server/public/"test-host*.html "$here/../../server/public/"test-host*.js "$here/public/"
cd "$here/../../client" && WIDGET_OUT="$here/public" VITE_WIDGET_API="$api" npx vite build --config vite.widget.config.js
grep -q "$api" "$here/public/widget.js" && echo "widget.js talks to $api"
