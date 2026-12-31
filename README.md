<div align="center">

# Margin

**A native macOS Markdown reader, annotator, and AI-assisted collaborative reviewer**

<p>
  <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
</p>

<p>
  <img src="https://img.shields.io/badge/macOS-14%2B%20Apple%20Silicon-000000?style=flat-square&logo=apple&logoColor=white" alt="macOS 14+ Apple Silicon">
  <img src="https://img.shields.io/badge/Version-1.0.0-213859?style=flat-square" alt="Version 1.0.0">
  <img src="https://img.shields.io/badge/Powered%20by-Orca-0A66C2?style=flat-square" alt="Powered by Orca">
  <img src="https://img.shields.io/badge/AI%20Agents-Antigravity%20%7C%20Codex%20%7C%20CodeBuddy-5B5FC7?style=flat-square" alt="Supported AI Agents">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-PolyForm%20Strict%201.0.0-D97706?style=flat-square" alt="PolyForm Strict License 1.0.0"></a>
</p>

<p>
  <a href="https://matthew-ymz.github.io/margin-download/">Download Page</a> ·
  <a href="https://github.com/Matthew-ymz/Margin/releases/latest">Releases</a> ·
  <a href="#prerequisites">Prerequisites</a> ·
  <a href="#key-features">Key Features</a> ·
  <a href="#keyboard-shortcuts">Shortcuts</a> ·
  <a href="#feature-guide">Feature Guide</a> ·
  <a href="#build-and-test">Build &amp; Test</a> ·
  <a href="#license-and-third-party-notices">License</a>
</p>

</div>

---

**Margin** is built for academic papers, technical documentation, and long-form manuscript review. It combines multi-tab Markdown reading, math & terminology lookup, inline annotations, diff merging, external-edit migration, linked notes, and A4 PDF export—paired with **Orca** and local AI agents for controlled, auditable collaborative revisions.

> [!NOTE]
> **License Notice**: © 2026 Matthew-ymz. Margin's own source code is licensed under the [PolyForm Strict License 1.0.0](LICENSE) (**Source-Available, not an OSI-approved open-source license**). Personal non-commercial use and non-commercial use by qualifying educational and public research institutions are permitted; unauthorized commercial use, modification, derivative works, and redistribution are prohibited. Third-party library and font licenses are listed in [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

---

## Prerequisites

> [!IMPORTANT]
> **Margin's AI review and workspace collaboration run on top of Orca.** Before enabling AI workflows, install **Orca** and at least one supported **AI Agent** client/CLI, and complete sign-in.

| Requirement | Specification | Notes |
|---|---|---|
| **OS** | macOS 14 (Sonoma) or later · Apple Silicon (`arm64`) | Intel Macs, Windows, and Linux are not currently supported |
| **Orca (Required for Project Mode)** | Local **Orca** desktop app | Default CLI path `/Applications/Orca.app/Contents/Resources/bin/orca`; handles workspace matching, session isolation, and collaborative edits |
| **AI Agent (At least one)** | Install and sign in to at least one of:<br>• **Antigravity** (`agy`)<br>• **Codex** (`codex`)<br>• **WorkBuddy / Tencent CodeBuddy** (`codebuddy`) | Margin bundles no LLMs or third-party agent code and invokes your locally installed CLI on demand. **WorkBuddy** in the UI calls `codebuddy` |
| **Build Tools (From Source)** | Node.js + Xcode Command Line Tools (`swiftc`) | Only needed when compiling `.app` from source or running offline tests |

> Offline Markdown reading, KaTeX math rendering, manual annotations, linked notes, and A4 PDF export work locally without installing any AI agent. Chat Q&A, batch annotation processing, AI term extraction/explanations, and figure generation require **Orca** and at least one configured **AI Agent**.

---

## Key Features

| Area | Highlights |
|---|---|
| 📑 **Multi-Tab Reading & Live Source Sync** | Open or drag multiple Markdown files into one window; switch smoothly between preview and source with debounced autosave; Light, Paper, Dark, and System themes |
| ✍️ **In-Place Annotations & Controlled Revisions** | Annotate text selections, headings, paragraphs, or images; batch-submit selected notes and inspect green-marked edits with per-hunk confirm/revert, automatic resolution matching, and one-click resolve |
| 💡 **Terminology & Math Symbol Lookup** | Local detection of glossaries, explicit definitions, and acronyms; interactive popovers for terms and LaTeX symbols with jump-to-definition, inline editing, AI extraction, and concise plain-language AI explanations |
| 🤖 **Concurrent Orca Multi-Agent Sessions** | Keep reading, annotating, editing source, switching threads, or queuing a follow-up while an assistant is running; switch between Antigravity, Codex, and WorkBuddy with isolated native sessions |
| 🖼️ **Image Region Annotations & Figure Generation** | Open full-resolution images with `⌘C` copy, press **`C`** to box-select local regions (auto-generating numbered red-box reference overlays for surgical AI edits), attach screenshots to notes/chat, or generate PNG/SVG figures |
| 🔗 **Linked Notes, Inline Rename & Slash Skills** | Click local Markdown links with heading/line anchors, inspect backlinks & suggestions, rename files inline on tabs with automatic backlink updates, and type **`/`** in chat to invoke installed local skills |
| 🔄 **External Edit Migration & A4 PDF Export** | Detects external editor changes and migrates pending annotations without losing backups; exports clean A4 PDFs preserving figures, equations, and full glossaries |

---

## Keyboard Shortcuts

| Shortcut | Action | Shortcut | Action |
|---|---|---|---|
| `⌘T` / `⌘O` | Open document(s) in new tab(s) | `⌘E` | Toggle Preview / Markdown Source |
| `⌘[` / `⌘]` | Previous / Next tab | `C` (Selection / Image Viewer) | Quick-annotate selection / Toggle image box-select |
| `⌘W` / `⇧⌘W` | Close current tab / Close window | `⌘F` / `⌘G` | Find in document / Find next |
| `⇧⌘N` | Open document in separate window | `⌘Y` | Toggle persistent Outline & Terms sidebar |
| `⌘N` | Start new chat thread in current document | `⌘S` / `⇧⌘S` | Save now / Export Markdown copy |
| `⇧⌘R` | Rename current Markdown file (updates backlinks) | `⌘P` | Export A4 PDF |
| `⌘ + Click` | Open web or DOI link in system browser | `/` (in chat input) | Search & attach installed local skills |

---

## Feature Guide

### Multi-Tab Documents & Inline Rename
- Click **`+`** in the title bar or press **`⌘T`** / **`⌘O`** (multi-select supported), or drag multiple Markdown files into the window. Each tab preserves its own scroll position, annotations, drafts, and chat threads.
- Click the filename in the toolbar to view the 30 most recent paths and reveal files in Finder; duplicate filenames automatically display their parent folder. Reopening an already-open path focuses its existing tab.
- **Inline Tab Rename**: Click the active tab title, right-click any Markdown tab, or press **`⇧⌘R`** to rename a file in place (keeping its extension, annotations, chats, attachments, and undo history). Margin automatically updates Markdown links pointing to the renamed file across the local Git worktree (or current folder outside Git) after backing up affected files.

### Slash Skills in Chat
- Type **`/`** in the chat composer or click **`/ Skills`** to search locally installed skills from `~/.agents/skills`, Codex, Antigravity, Gemini, CodeBuddy, Claude user directories, Orca built-ins, and Codex plugin caches.
- Select one or more skills with arrow keys + Enter/Tab (without sending immediately). Selected skills persist with drafts and are also included during batch processing when no chat files/images are attached.

### Chat Attachments & Direct Manuscript Edits
- Click the paperclip button, drag files into the chat composer, or paste files copied in Finder with **`⌘V`**. Dragging a Markdown file onto the reading pane still opens it as a document.
- Supports PDF, Word, Markdown, PowerPoint, Keynote, Excel, Pages, Numbers, OpenDocument, TXT, CSV, JSON, LaTeX, BibTeX, and EPUB (up to 8 files per message, 64 MB each, 96 MB total; images counted separately).
- Ask directly in chat (e.g., *"Rewrite Section 2 using the method in the attached PDF"*). Project assistants edit a sibling working draft and Margin diffs, backs up, and writes back with green highlights and a **View Changes** link; write *"answer only, do not edit"* when you only want discussion.
- Snapshots of sent attachments are stored locally per document. Standalone non-Codex assistants receive locally extracted text (via PDFKit / macOS Spotlight importers) within the 180 KB limit.

### Linked Notes, Resizable Sidebar & Reference Screenshots
- Click local Markdown links to open target notes in the same window, supporting relative paths, heading anchors, and `#L56-L78` line ranges. Open **Linked Notes** (toolbar or bottom of document) to inspect outgoing links, backlinks, mutual links, and suggested related notes, or copy a ready-to-paste Markdown link.
- Drag the divider between the reader and sidebar to resize (double-click to reset). Paste or drag up to 8 reference images (48 MB total per round) into chat, text notes, or image region notes.
- Interrupted project jobs keep their working draft on disk; reopen the document and click **Check Working Draft → Verify & Apply** to safely merge completed edits without re-running the model.

### Work Continuously While Waiting
- While an assistant is running, continue switching threads, adjusting models or reasoning effort, editing shared conventions (`pins`), adding new annotations, or editing source.
- Press **`⌘N`** to start a parallel thread in the same document, or hit Enter / **Queue** in the same thread to enqueue one follow-up prompt (auto-sent only if the previous turn succeeds and the text hasn't changed).
- New annotations added during a batch run stay unlocked; non-overlapping manual edits and assistant edits merge automatically, while conflicts preserve your manual edits and notes.

### Models & Reasoning Effort
- Click the assistant selector below the chat box to switch between **Antigravity**, **Codex**, and **WorkBuddy (CodeBuddy)**. Available models and reasoning levels are queried from the active Orca workspace (falling back offline to `src/provider-models.json`).
- Selections are saved per document conversation without changing system defaults.

### Reading, Annotations & Diff Review
- Supports collapsible YAML frontmatter, collapsible Appendix sections ("附录" / "Appendix" / "Appendices", configurable in `Aa`), single-click web & DOI links, bidirectional footnote jumps, GitHub/Obsidian callouts, and `$...$`, `$$...$$`, `\(...\)`, `\[...\]`, `equation`, and `align` math environments.
- Source mode (`⌘E`) auto-saves after ~0.23s idle (or ~1s during continuous typing) and flushes before switching windows, submitting batches, or quitting.
- Notes are selected by default and unchecked selections persist to the next round. Batch processing writes directly to the manuscript with local green highlights—confirm or revert individual hunks in the **Changes** tab. Heading-anchored notes match section edits cleanly, displaced edits match flexible verbatim/description receipts, and every pending note also provides a one-click **`✓` Resolve** button.

### Terminology Lookup & A4 PDF Export
- Click dotted terms or equations containing known symbols to open the definition card (switch between multiple symbols in one equation), jump to the definition, ignore false positives, edit inline, request a plain-language **AI Brief**, or ask the assistant in chat.
- Open **`⌘Y` → Terms & Symbols** to search terms and LaTeX symbols (`γ` or `\gamma`), or run **AI Extract** to build a cached local glossary for the manuscript without modifying the `.md` file.
- Choose **Save → Export PDF…** (or **`⌘P`**) for A4 paginated PDF output preserving figures, KaTeX equations, and expanded glossaries without chat, annotations, or UI highlights.

### External Edits & Conflict Protection
- Review state is linked by canonical local file path. When an external editor modifies the file, Margin prompts to **Reload & Migrate Notes**; edits made while closed sync on next open.
- Disjoint changes merge automatically; overlapping conflicts let you pick which version to keep while backing up the other locally.

### Orca Review, Workspace Matching & Figures
- For batch edits, Margin writes a temporary sibling working draft (`*.margin-*.md`) so relative image and note links remain intact, validates diffs and new images, backs up the original, writes back atomically, and cleans up once saved.
- **Image Region Annotations & Copy**: Click any figure to open the lightbox viewer with zoom and **`⌘C`** copy; press **`C`** to box-select local regions. On submission, Margin renders numbered red-box reference images for the Orca assistant and constrains edits to the selected regions.
- Requesting a figure (e.g., *"plot a curve illustrating this equation"*) invokes the project's `nature-figure` skill to output crisp PNG or SVG files under `figures/` (loaded at raw bytes without JPEG re-encoding, up to 32 MB each).
- Click the workspace header in the sidebar to inspect directory, branch, Git worktree, or member-repo bindings, or switch to standalone CLI mode for files outside Orca projects.

### Local Data & Boundaries
- Only the current task and necessary context are sent. In Orca mode, the 120 KB limit covers only instructions and excerpts (the manuscript is read from disk); standalone mode has a 180 KB input limit and warns rather than silently truncating.
- Drafts, session links, backups, attachments, and recoveries are stored locally (unencrypted) under `~/Library/Application Support/Margin/`. Supports UTF-8 Markdown up to 4 MB. Built for Apple Silicon on macOS 14+ with local ad-hoc signing (not Apple-notarized).

---

## Build and Test

> Requirements: macOS 14+ (Apple Silicon), Node.js, and Swift compiler (`swiftc`). Offline copies of `markdown-it`, `KaTeX`, WOFF2 fonts, `jsdiff`, and their licenses are vendored in `src/vendor/`.

### 1. Build the macOS App (`.build/Margin.app`)

```sh
./build.sh
```

### 2. Build the Standalone Web Demo (`Margin.html`)

```sh
node src/build.js
```

### 3. Run the Offline Test Suite

The tests below make no live model requests (always point scratch test directories to `.build/`, never real document folders):

```sh
./tests/skills.sh
./tests/backlinks.sh
./tests/rename.sh
./tests/jobs.sh
./tests/recovery.sh
./tests/workspaces.sh
./tests/comment-images.sh
./tests/chat-images.sh
./tests/chat-files.sh
./tests/note-links.sh
swiftc -D MARGIN_TEST native/*.swift tests/NativeChecks.swift -o .build/mac-check
for t in mac blocks project position reading review terms models; do
  .build/mac-check "$PWD/.build/Margin.html" "$PWD/.build/qa2" "tests/$t.js"
done
```

> `tests/live.js` and `tests/live-chat.js` require real model calls.

---

## License and Third-Party Notices

- **Margin Project License**: © 2026 Matthew-ymz. Margin's own source code and assets are licensed under the **[PolyForm Strict License 1.0.0](LICENSE)** ([official text](https://polyformproject.org/licenses/strict/1.0.0)), a **Source-Available** license (not an OSI-approved open-source license).
  - ✅ Permitted: Personal non-commercial use, and non-commercial use by educational and public research institutions as specified in the license.
  - ❌ Prohibited without separate written permission: Commercial use.
  - ❌ Not granted: Rights to modify, create derivative works, or redistribute the software.
  - Built bundles include `LICENSE.txt` inside `Margin.app/Contents/Resources/`.
- **Third-Party Components & Fonts**: `markdown-it` (MIT), `KaTeX` (MIT), `KaTeX Fonts` (SIL OFL 1.1), and `jsdiff` (BSD-3-Clause) inside `src/vendor/` retain their original licenses and copyright notices; see [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).
- **Trademark Disclaimer**: Margin is an independent local client that invokes external CLIs on demand and bundles no third-party assistant code. Orca, Antigravity, Codex, WorkBuddy, CodeBuddy, Apple, and macOS are trademarks of their respective owners.
