#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
swiftc native/{Providers,Antigravity,PicturePrompt,ModelChoice,WorkingDraft,WorkspaceMatch,OrcaReceipt,Documents,NoteLinks,CommentImages,ChatFiles}.swift tests/WorkspaceChecks.swift -o .build/workspace-check
.build/workspace-check
./tests/jobs.sh
.build/jobs-check "$PWD/.build/Margin.html" "$(mktemp -d "$PWD/.build/workspace.XXXXXX")" tests/workspaces.js --fixture
