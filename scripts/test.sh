#!/usr/bin/env bash
# Runs all simulated checks for UGREEN Studio (no headphones required).
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DESKTOP="$ROOT/apps/desktop"

cd "$ROOT"
echo "-- cargo test --workspace --"
cargo test --workspace
echo "-- cargo clippy --workspace --all-targets --"
cargo clippy --workspace --all-targets -- -D warnings

cd "$DESKTOP"
if [[ ! -d node_modules ]]; then
  npm install --no-audit --no-fund
fi
echo "-- frontend typecheck / lint / build --"
npm run typecheck
npm run lint
npm run build

echo "All simulated checks passed. Hardware test is separate (see docs/testing.md)."
