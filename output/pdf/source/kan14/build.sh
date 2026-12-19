#!/usr/bin/env bash
# Builds ../../KAN-14-client-feature-overview.pdf from index.html using headless Chrome.
set -euo pipefail
cd "$(dirname "$0")"
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
"$CHROME" --headless=new --disable-gpu --no-pdf-header-footer \
  --virtual-time-budget=4000 \
  --print-to-pdf="../../KAN-14-client-feature-overview.pdf" \
  "file://$PWD/index.html"
