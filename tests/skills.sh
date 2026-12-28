#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
mkdir -p .build
node src/build.js --mac
sources=()
for f in native/*.swift;do [[ $f == native/Providers.swift ]] || sources+=("$f");done
swiftc -D MARGIN_TEST "${sources[@]}" tests/NativeChecks.swift tests/TestAssistant.swift -o .build/skills-check
d=$(mktemp -d "$PWD/.build/skills-XXXXXX")
echo "$d"
home="$d/SkillsHome"
mkdir -p "$home/.agents/skills/research-markdown" "$home/.codex/skills/nature-figure" "$home/.codex/plugins/cache/example/word/1.0/skills/report"
printf '%s\n' '---' 'name: research-markdown' 'description: >-' '  科研报告写作' '  结构与表达' '---' 'SYNTHETIC_SKILL_TEXT' > "$home/.agents/skills/research-markdown/SKILL.md"
printf '%s\n' '---' 'name: nature-figure' 'description: "画论文图"' '---' 'SYNTHETIC_FIGURE' > "$home/.codex/skills/nature-figure/SKILL.md"
printf '%s\n' '---' 'name: report' 'description: Word report' '---' 'NEVER_SENT' > "$home/.codex/plugins/cache/example/word/1.0/skills/report/SKILL.md"
ln -s "$home/.agents/skills/research-markdown" "$home/.codex/skills/research-markdown"
mkdir -p "$d/unrelated"
printf '%s\n' 'OUTSIDE ROOT' > "$d/unrelated/SKILL.md"
ln -s "$d/unrelated" "$home/.codex/skills/unrelated"
.build/skills-check "$PWD/.build/Margin.html" "$d" tests/skills.js --fixture
