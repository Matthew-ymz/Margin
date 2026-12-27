#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
node src/build.js --mac
sources=()
for f in native/*.swift; do
    if [[ $f != native/Providers.swift ]]; then sources+=("$f"); fi
done
swiftc -D MARGIN_TEST "${sources[@]}" tests/NativeChecks.swift tests/TestAssistant.swift -o .build/jobs-check
.build/jobs-check "$PWD/.build/Margin.html" "$(mktemp -d "$PWD/.build/jobs.XXXXXX")" tests/jobs.js --fixture
.build/jobs-check "$PWD/.build/Margin.html" "$(mktemp -d "$PWD/.build/term-test.XXXXXX")" tests/term-ai.js --fixture
image_dir=$(mktemp -d "$PWD/.build/image-batch.XXXXXX")
printf '%s' 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=' | base64 -D > "$image_dir/shuffle_2x4.png"
.build/jobs-check "$PWD/.build/Margin.html" "$image_dir" tests/image-batch.js --fixture
.build/jobs-check "$PWD/.build/Margin.html" "$(mktemp -d "$PWD/.build/comment-drop.XXXXXX")" tests/comment-drop.js --fixture
