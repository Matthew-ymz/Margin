#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
node src/build.js --mac
sources=()
for f in native/*.swift;do [[ $f == native/Providers.swift ]] || sources+=("$f");done
# Exercise the real polling and writeback code past the former deadline,
# with a local executable in place of Orca. The test also asserts its path.
d=$(mktemp -d "$PWD/.build/recovery-test-XXXXXX")
sed -e 's|URL(fileURLWithPath:"/Applications/Orca.app/Contents/Resources/bin/orca")|URL(fileURLWithPath:CommandLine.arguments[2]).appendingPathComponent("mock")|' \
    -e 's/Date().addingTimeInterval(300)/Date().addingTimeInterval(-1)/' native/Providers.swift > "$d/Fixture.swift"
! grep -q '/Applications/Orca.app' "$d/Fixture.swift" || exit 1
swiftc -D MARGIN_TEST "${sources[@]}" "$d/Fixture.swift" tests/RecoveryChecks.swift -o "$d/check"
for mode in ack-gap supplement supplement-interrupt wrong-batch duplicate missing-sheet malformed no-op open image-only sheet-race rename wait interrupt chat shared shared-interrupt race long later quote no-name wrong-id wrong-session failed unproven refused fenced bad-history unchanged; do
  work=$(mktemp -d "$PWD/.build/recovery-test-XXXXXX")
  cp tests/recovery-provider.py "$work/mock"
  chmod +x "$work/mock"
  "$d/check" "$PWD/.build/Margin.html" "$work" "$mode"
done
