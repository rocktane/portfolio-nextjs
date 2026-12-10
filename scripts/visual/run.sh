#!/bin/sh
# Construit, démarre le site sur 3201 (assistant simulé), capture dans $1 et compare à
# $BASELINE (screenshots/before par défaut).
set -e
out=${1:-screenshots/after}
stop() { lsof -ti tcp:3201 -sTCP:LISTEN | xargs kill 2>/dev/null || true; }
stop
[ "$SKIP_BUILD" = 1 ] || bun run build > /dev/null
CHAT_MOCK=1 bun run start -- --port 3201 > /dev/null 2>&1 &
server=$!
trap 'kill $server 2>/dev/null; stop' EXIT
until curl -s -o /dev/null localhost:3201; do sleep 0.5; done
node scripts/visual/capture.mjs "$out"
node scripts/visual/compare.mjs "${BASELINE:-screenshots/before}" "$out" "${2:-screenshots/compare.html}"
