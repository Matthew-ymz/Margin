#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
node src/build.js --mac
swiftc -D WINDOW_CHECK native/*.swift tests/RenameChecks.swift -o .build/rename-check
work=$(mktemp -d "$PWD/.build/rename-XXXXXX")
echo "$work"
.build/rename-check "$PWD/.build/Margin.html" "$work" rename
.build/rename-check "$PWD/.build/Margin.html" "$work" restore
