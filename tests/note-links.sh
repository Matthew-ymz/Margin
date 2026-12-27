#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
node src/build.js --mac
swiftc -D WINDOW_CHECK native/*.swift tests/NoteLinkChecks.swift -o .build/links-check
.build/links-check "$PWD/.build/Margin.html" "$(mktemp -d "$PWD/.build/links-XXXXXX")"
