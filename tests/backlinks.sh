#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
node src/build.js --mac
swiftc -D WINDOW_CHECK native/*.swift tests/BacklinkChecks.swift -o .build/backlinks-check
work=$(mktemp -d "$PWD/.build/backlinks-XXXXXX")
echo "$work"
.build/backlinks-check "$PWD/.build/Margin.html" "$work"
