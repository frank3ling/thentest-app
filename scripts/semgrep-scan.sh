#!/usr/bin/env bash
# Run semgrep with OWASP Top 10 ruleset against the API codebase
# Usage: ./scripts/semgrep-scan.sh [--ci]

set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

if ! command -v semgrep &>/dev/null; then
  echo "❌ semgrep not installed. Install with: brew install semgrep"
  exit 1
fi

ARGS=(
  --config "p/owasp-top-ten"
  --config "p/typescript"
  --exclude "node_modules"
  --exclude "dist"
  --exclude "data"
  --exclude "__tests__"
  --metrics off
)

if [[ "${1:-}" == "--ci" ]]; then
  ARGS+=(--error --json)
fi

echo "🔍 Running semgrep OWASP + TypeScript rules..."
semgrep scan "${ARGS[@]}" "$REPO_ROOT/code/api/src/"
