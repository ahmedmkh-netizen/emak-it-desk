#!/usr/bin/env bash
# Publish the page and keep version.json in step with the BUILD in index.html.
#
# Every page deploy must go through this script, so the version number can never
# drift from the file again. It contains no secrets: the GitHub token is read from
# $GITHUB_TOKEN, or from the file named by $GITHUB_TOKEN_FILE.
#
#   GITHUB_TOKEN_FILE=~/.token bash tools/publish.sh "commit message"
#
set -euo pipefail

cd "$(dirname "$0")/.."

TOKEN="${GITHUB_TOKEN:-}"
if [ -z "$TOKEN" ] && [ -n "${GITHUB_TOKEN_FILE:-}" ] && [ -f "${GITHUB_TOKEN_FILE}" ]; then
  TOKEN="$(cat "${GITHUB_TOKEN_FILE}")"
fi
if [ -z "$TOKEN" ]; then
  echo "publish: no token. Set GITHUB_TOKEN or GITHUB_TOKEN_FILE." >&2
  exit 2
fi

BUILD="$(grep -o 'const BUILD = "v[0-9.]*"' index.html | head -1 | grep -o 'v[0-9.]*')"
if [ -z "$BUILD" ]; then
  echo "publish: could not read BUILD from index.html" >&2
  exit 3
fi

python3 - "$BUILD" <<'PY'
import json, io, sys
build = sys.argv[1]
path = 'version.json'
try:
    cur = json.load(io.open(path, encoding='utf-8'))
except Exception:
    cur = {}
cur.update({'build': build, 'app': 'EMAK IT Desk', 'worker': 'see /health',
            'note': 'written by tools/publish.sh from index.html at every page deploy'})
io.open(path, 'w', encoding='utf-8').write(json.dumps(cur, ensure_ascii=False, indent=1) + '\n')
print('publish: version.json ->', build)
PY

git add -A
if git diff --cached --quiet; then
  echo "publish: nothing to commit (already at $BUILD)"
else
  git -c user.name="EMAK Bot" -c user.email="bot@emak.local" commit -q -m "${1:-page build $BUILD}"
fi

REMOTE="https://x-access-token:${TOKEN}@github.com/$(git remote get-url origin | sed -E 's#.*github\.com[/:]([^/]+/[^/.]+)(\.git)?#\1#').git"
git push "$REMOTE" HEAD:main
echo "publish: pushed $BUILD"
