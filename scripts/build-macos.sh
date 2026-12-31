#!/usr/bin/env bash
# Builds UGREEN Studio release binaries for macOS (DMG + .app).
# Requires Xcode Command Line Tools, Rust stable, Node.js 20+.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DESKTOP="$ROOT/apps/desktop"

echo "== UGREEN Studio: macOS release build =="
echo "Workspace: $ROOT"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "This script must run on macOS (IOBluetooth is only available there)." >&2
  exit 1
fi

if [[ "$#" -eq 0 ]]; then
  echo "-- cargo test --workspace --"
  (cd "$ROOT" && cargo test --workspace)
fi

cd "$DESKTOP"
if [[ ! -d node_modules ]]; then
  npm install --no-audit --no-fund
fi
npm run typecheck
npm run tauri build

echo
echo "Artifacts:"
ls -d "$ROOT"/target/release/bundle/dmg/* "$ROOT"/target/release/bundle/macos/*.app 2>/dev/null || true
