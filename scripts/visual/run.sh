#!/bin/sh
# Construit, démarre le site sur 3201, capture dans $1 et compare à screenshots/before.
set -e
out=${1:-screenshots/after}
pkill -f "next start --port 3201" 2>/dev/null || true
[ "$SKIP_BUILD" = 1 ] || bun run build > /dev/null
bun run start -- --port 3201 > /dev/null 2>&1 &
server=$!
trap 'kill $server 2>/dev/null; pkill -f "next start --port 3201" 2>/dev/null || true' EXIT
until curl -s -o /dev/null localhost:3201; do sleep 0.5; done
node scripts/visual/capture.mjs "$out"
node scripts/visual/compare.mjs screenshots/before "$out" "${2:-screenshots/compare.html}"
