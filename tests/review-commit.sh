#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
swiftc native/{Providers,Antigravity,PicturePrompt,ModelChoice,WorkingDraft,WorkspaceMatch,OrcaReceipt,Documents,NoteLinks,CommentImages,ChatFiles}.swift tests/ReviewCommitChecks.swift -o .build/review-commit-check
.build/review-commit-check
