#!/usr/bin/env bash
# Publishes Trailback to a new GitHub repository and switches on GitHub Pages.
# macOS / Linux equivalent of publish-to-github.ps1. Usage: scripts/publish-to-github.sh [repo-name]
set -euo pipefail
cd "$(dirname "$0")/.."
REPO="${1:-trailback}"

for cmd in git gh; do
  command -v "$cmd" >/dev/null || { echo "'$cmd' is not installed (git: https://git-scm.com, gh: https://cli.github.com)"; exit 1; }
done
gh auth status >/dev/null 2>&1 || gh auth login --web --git-protocol https --scopes workflow
gh auth status 2>&1 | grep -q workflow || gh auth refresh -h github.com -s workflow
gh auth setup-git >/dev/null 2>&1 || true

if command -v npm >/dev/null; then npm install --no-audit --no-fund || echo "npm install failed; GitHub will install dependencies."; fi

mkdir -p .github/workflows && cp ci/deploy.yml .github/workflows/deploy.yml

if [ ! -d .git ]; then
  git init -b main >/dev/null
  git add -A && git commit -q -m "Initial version of Trailback"
else
  git add -A && (git diff --cached --quiet || git commit -q -m "chore: update")
fi

OWNER="$(gh api user --jq .login)"
if ! gh repo view "$OWNER/$REPO" >/dev/null 2>&1; then
  gh repo create "$REPO" --public --source . --remote origin \
    --description "Record a trip through several stops, then get guided back the exact way you came."
fi
gh api -X POST "repos/$OWNER/$REPO/pages" -f build_type=workflow >/dev/null 2>&1 \
  || gh api -X PUT "repos/$OWNER/$REPO/pages" -f build_type=workflow >/dev/null 2>&1 || true
git push -u origin main

echo
echo "Build progress: https://github.com/$OWNER/$REPO/actions"
echo "App link (after about 2 minutes): https://$OWNER.github.io/$REPO/"
