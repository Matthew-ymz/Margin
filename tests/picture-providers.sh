#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
dir=$(mktemp -d "$PWD/.build/picture-fixture-XXXXXX")
for name in antigravity codebuddy codex; do
    cp tests/picture-provider.py "$dir/$name"
    chmod +x "$dir/$name"
done
# Compile the real provider code with binary lookup restricted to the fixture.
python3 - "$dir" <<'PY'
from pathlib import Path
import sys
for name,entry,expr in [('Antigravity','static var binary: URL?', '"antigravity"'),('Providers','static func binary(_ name:String)->URL?', 'name')]:
    src=Path('native/'+name+'.swift').read_text()
    start=src.index('{',src.index(entry))+1
    end=src.index('\n    }',start)
    fixture='return URL(fileURLWithPath:CommandLine.arguments[1],isDirectory:true).appendingPathComponent('+expr+')'
    (Path(sys.argv[1])/(name+'.swift')).write_text(src[:start]+fixture+src[end:])
PY
swiftc "$dir/"*.swift native/{PicturePrompt,ModelChoice,WorkingDraft,WorkspaceMatch,OrcaReceipt,Documents,NoteLinks,CommentImages,ChatFiles}.swift tests/PictureProviderChecks.swift -o "$dir/check"
"$dir/check" "$dir"
