#!/bin/bash
# Exercise the packaged WebKit UI and production session/receipt code. Only the
# Orca executable is substituted, and no assistant ever receives the document.
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
d=$(mktemp -d "$PWD/.build/term-session-XXXXXX")
if [[ -z ${1:-} ]]; then node src/build.js --mac; fi
sources=()
for f in native/*.swift;do [[ $f == native/Providers.swift ]] || sources+=("$f");done
sed 's|URL(fileURLWithPath:"/Applications/Orca.app/Contents/Resources/bin/orca")|URL(fileURLWithPath:CommandLine.arguments[2]).appendingPathComponent("mock")|' native/Providers.swift > "$d/Fixture.swift"
if grep -q '/Applications/Orca.app' "$d/Fixture.swift"; then exit 1; fi
swiftc -D MARGIN_TEST "${sources[@]}" "$d/Fixture.swift" tests/TermSessionChecks.swift -o "$d/check"
cp tests/term-session.py "$d/mock"
chmod +x "$d/mock"
"$d/check" "${1:-$PWD/.build/Margin.html}" "$d"
