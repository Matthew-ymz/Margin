#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
if [[ -z ${1:-} ]];then node src/build.js --mac;fi
swiftc native/ReaderView.swift tests/WebLinkChecks.swift -o .build/web-links-check
.build/web-links-check "${1:-$PWD/.build/Margin.html}"
