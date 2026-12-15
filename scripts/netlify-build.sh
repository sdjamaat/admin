#!/usr/bin/env bash
# Netlify build entry point (see netlify.toml).
#   dev  - previews (PRs and the `main` branch deploy): use the dev Firebase
#          project, stored in Netlify as the legacy GATSBY_FIREBASE_* vars.
#   prod - the `production` branch: use VITE_FIREBASE_* as set in Netlify.
# Refuses to build if the Firebase project isn't the expected one.
set -euo pipefail

case "${1:-}" in
  dev)
    for k in API_KEY APP_ID AUTH_DOMAIN DATABASE_URL MEASUREMENT_ID MESSAGING_SENDER_ID PROJECT_ID STORAGE_BUCKET; do
      v="GATSBY_FIREBASE_$k"
      export "VITE_FIREBASE_$k=${!v:-}"
    done
    expected=sdj-website
    ;;
  prod) expected=sdj-production ;;
  *) echo "usage: $0 dev|prod" >&2; exit 2 ;;
esac

actual="${VITE_FIREBASE_PROJECT_ID:-}"
if [ "$actual" != "$expected" ]; then
  echo "Refusing to build: Firebase project is '$actual', expected '$expected'" >&2
  exit 1
fi

npm run build
