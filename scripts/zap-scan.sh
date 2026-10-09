#!/usr/bin/env bash
set -euo pipefail

# OWASP ZAP API Scan against local invariants-system
# Requires: Docker, running API on localhost:3000
#
# Usage:
#   ./scripts/zap-scan.sh              # full scan
#   ./scripts/zap-scan.sh --baseline   # quick baseline (passive only)

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$SCRIPT_DIR")"
REPORT_DIR="${ZAP_REPORT_DIR:-$PROJECT_ROOT/reports}"
OPENAPI_URL="http://host.docker.internal:3000/api/v1/openapi.json"
ZAP_IMAGE="ghcr.io/zaproxy/zaproxy:stable"
TIMESTAMP=$(date +%Y%m%d-%H%M%S)

# Parse args
SCAN_TYPE="api"
if [[ "${1:-}" == "--baseline" ]]; then
  SCAN_TYPE="baseline"
fi

# Verify API is running
if ! curl -sf http://localhost:3000/api/v1/health > /dev/null 2>&1; then
  echo "ERROR: API is not running on localhost:3000"
  echo "Start it with: cd code/api && npm run dev"
  exit 1
fi

# Create report directory
mkdir -p "$REPORT_DIR"

echo "=== OWASP ZAP $SCAN_TYPE scan ==="
echo "Target: $OPENAPI_URL"
echo "Report: $REPORT_DIR/zap-report-$TIMESTAMP.html"
echo ""

if [[ "$SCAN_TYPE" == "baseline" ]]; then
  # Passive-only baseline scan (fast, ~2 min)
  docker run --rm \
    -v "$REPORT_DIR:/zap/wrk:rw" \
    "$ZAP_IMAGE" \
    zap-baseline.py \
    -t "http://host.docker.internal:3000" \
    -r "zap-report-$TIMESTAMP.html" \
    -J "zap-report-$TIMESTAMP.json" \
    -I \
    || true
else
  # Full API scan using OpenAPI spec
  docker run --rm \
    -v "$REPORT_DIR:/zap/wrk:rw" \
    "$ZAP_IMAGE" \
    zap-api-scan.py \
    -t "$OPENAPI_URL" \
    -f openapi \
    -r "zap-report-$TIMESTAMP.html" \
    -J "zap-report-$TIMESTAMP.json" \
    -I \
    || true
fi

echo ""
echo "=== Scan complete ==="
echo "HTML report: $REPORT_DIR/zap-report-$TIMESTAMP.html"
echo "JSON report: $REPORT_DIR/zap-report-$TIMESTAMP.json"
echo ""
echo "Review findings and document relevant ones in spec/FINDINGS.md"
