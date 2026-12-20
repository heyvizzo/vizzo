#!/usr/bin/env bash
# Makes build/background.png and build/background@2x.png, the DMG window's drag-to-Applications background
# (scripts/dmg-background.swift). electron-builder picks them up from build/ and merges them into a HiDPI TIFF.
#   npm run dmg-background
set -euo pipefail
cd "$(dirname "$0")/.."

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
swiftc -O scripts/dmg-background.swift -o "$tmp/draw"
"$tmp/draw" build/background.png 1
"$tmp/draw" build/background@2x.png 2
echo "✓ build/background.png, build/background@2x.png"
