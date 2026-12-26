# Third-Party Notices and Licenses

Margin's own source code and original assets are governed separately by Margin's project license ([PolyForm Strict License 1.0.0](LICENSE), Copyright © 2026 Matthew-ymz).

The third-party libraries and font files bundled in `src/vendor/` remain subject to their respective original open-source and open-font licenses listed below. Margin's project license does not restrict or override the rights granted by these upstream licenses for those components.

---

## Bundled Third-Party Components

| Component | Version | Included Files | License (SPDX) | Copyright | License Text |
|---|---|---|---|---|---|
| **markdown-it** | 14.1.1 | `src/vendor/markdown-it.min.js` | `MIT` | Copyright (c) 2014 Vitaly Puzrin, Alex Kocharin | `src/vendor/markdown-it.LICENSE` |
| **KaTeX** (JS & CSS) | 0.16.11 | `src/vendor/katex.min.js`, `src/vendor/katex.min.css` | `MIT` | Copyright (c) 2013-2020 Khan Academy and other contributors | `src/vendor/katex.LICENSE` |
| **KaTeX Fonts** (20 `.woff2` files) | Font v1.1 (bundled with KaTeX 0.16.11) | `src/vendor/fonts/KaTeX_*.woff2` | `OFL-1.1` | Copyright (c) 2009-2010 Design Science, Inc.; Copyright (c) 2014-2018 Khan Academy | `src/vendor/fonts/OFL.txt` |
| **diff** (`jsdiff`) | 8.0.3 | `src/vendor/diff.min.js` | `BSD-3-Clause` | Copyright (c) 2009-2015 Kevin Decker | `src/vendor/diff.LICENSE` |

### Key Compliance Notes

1. **MIT (`markdown-it`, `KaTeX`)**: Upstream copyright notices and permission notices are preserved in `src/vendor/*.LICENSE` and embedded into generated HTML outputs by `src/build.js`.
2. **BSD-3-Clause (`diff` / `jsdiff`)**: Upstream copyright notice, license conditions, and disclaimer are preserved in `src/vendor/diff.LICENSE` and embedded into generated HTML outputs. Neither the name of the copyright holder nor the names of its contributors may be used to endorse or promote products derived from this software without specific prior written permission.
3. **SIL Open Font License 1.1 (`KaTeX Fonts`)**:
   - The 20 bundled `.woff2` files carry Reserved Font Names (`KaTeX_AMS`, `KaTeX_Caligraphic`, `KaTeX_Fraktur`, `KaTeX_Main`, `KaTeX_Math`, `KaTeX_SansSerif`, `KaTeX_Script`, `KaTeX_Size1`, `KaTeX_Size2`, `KaTeX_Size3`, `KaTeX_Size4`, `KaTeX_Typewriter`).
   - Neither the Font Software nor any individual component may be sold by itself; it may be bundled, embedded, redistributed, and/or sold with software under the conditions of `src/vendor/fonts/OFL.txt`.
   - `build.sh` copies this notice file and `src/vendor/fonts/OFL.txt` into `Margin.app/Contents/Resources/` for binary app distributions.

### Upstream Sources

- markdown-it: https://github.com/markdown-it/markdown-it
- KaTeX: https://github.com/KaTeX/KaTeX
- SIL Open Font License 1.1: https://openfontlicense.org
- jsdiff (`diff`): https://github.com/kpdecker/jsdiff

---

## External Tools and Trademarks

Margin optionally invokes locally installed external command-line tools (such as `orca`, `agy`, `codex`, and `codebuddy`) as separate user-installed processes. Margin does not bundle, link, or redistribute any code from those tools.

All third-party product names and trademarks mentioned in the documentation or UI (including Orca, Antigravity, Codex, WorkBuddy, Tencent CodeBuddy, Apple, and macOS) belong to their respective owners. Margin is an independent project and is not affiliated with or endorsed by those vendors.
