#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")"
mkdir -p .build/AppIcon.iconset
app="$PWD/.build/Margin.app"
mkdir -p "$app/Contents/MacOS" "$app/Contents/Resources"
node src/build.js --mac
cp .build/Margin.html .build/NoteIndex.js "$app/Contents/Resources/"
cp LICENSE "$app/Contents/Resources/LICENSE.txt"
cp THIRD_PARTY_NOTICES.md "$app/Contents/Resources/"
cp src/vendor/fonts/OFL.txt "$app/Contents/Resources/KaTeX-Fonts-OFL.txt"
cp native/Info.plist "$app/Contents/"
plutil -lint "$app/Contents/Info.plist"
swift - .build/AppIcon.iconset < native/Icon.swifttool
iconutil --convert icns --output "$app/Contents/Resources/AppIcon.icns" .build/AppIcon.iconset
swiftc -O -target arm64-apple-macos14.0 native/*.swift -o "$app/Contents/MacOS/Margin"
xattr -cr "$app"
codesign --force --sign - --identifier local.margin.reader "$app"
codesign --verify --deep --strict --verbose=2 "$app"
echo "$app"
