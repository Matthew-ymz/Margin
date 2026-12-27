#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
node src/build.js --mac
sources=()
for f in native/*.swift; do
    if [[ $f != native/Providers.swift ]]; then sources+=("$f"); fi
done
swiftc -D MARGIN_TEST "${sources[@]}" tests/CommentImageChecks.swift tests/TestAssistant.swift -o .build/comment-check
.build/comment-check "$PWD/.build/Margin.html" "$(mktemp -d "$PWD/.build/photos-XXXXXX")"
