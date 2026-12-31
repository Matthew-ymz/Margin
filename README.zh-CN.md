<div align="center">

# Margin 页边

**面向 macOS 的原生 Markdown 阅读、批注与 AI 协同审阅工具**

<p>
  <a href="README.md">English</a> · <strong>简体中文</strong>
</p>

<p>
  <img src="https://img.shields.io/badge/macOS-14%2B%20Apple%20Silicon-000000?style=flat-square&logo=apple&logoColor=white" alt="macOS 14+ Apple Silicon">
  <img src="https://img.shields.io/badge/Version-1.0.0-213859?style=flat-square" alt="Version 1.0.0">
  <img src="https://img.shields.io/badge/Powered%20by-Orca-0A66C2?style=flat-square" alt="Powered by Orca">
  <img src="https://img.shields.io/badge/AI%20Agents-Antigravity%20%7C%20Codex%20%7C%20CodeBuddy-5B5FC7?style=flat-square" alt="Supported AI Agents">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-PolyForm%20Strict%201.0.0-D97706?style=flat-square" alt="PolyForm Strict License 1.0.0"></a>
</p>

<p>
  <a href="https://matthew-ymz.github.io/margin-download/">下载页</a> ·
  <a href="https://github.com/Matthew-ymz/Margin/releases/latest">版本发布</a> ·
  <a href="#使用前提">使用前提</a> ·
  <a href="#核心特性">核心特性</a> ·
  <a href="#常用快捷键">快捷键</a> ·
  <a href="#功能详解">功能详解</a> ·
  <a href="#构建与测试">构建与测试</a> ·
  <a href="#软件许可与第三方声明">软件许可</a>
</p>

</div>

---

**Margin（页边）** 专为学术论文、技术文档与长文审稿场景打造，集多标签 Markdown 阅读、公式与术语速查、就地批注、差异合并、关联笔记、外部改动迁移与 A4 PDF 导出于一体，并基于 **Orca** 与本机 AI 助手实现可控的协同改稿。

> [!NOTE]
> **授权说明**：© 2026 Matthew-ymz。Margin 自有源码采用 [PolyForm Strict License 1.0.0](LICENSE)（**源码可见，非 OSI 开源许可证**）——允许个人非商业使用及教育、公共研究等条款列明机构使用；禁止未经授权的商业使用、修改衍生及再分发。第三方组件与字体许可请见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。

---

## 使用前提

> [!IMPORTANT]
> **Margin 的 AI 审稿与工作区协同功能基于 Orca 运行。** 使用前请先安装 **Orca** 以及至少一种受支持的 **AI Agent** 客户端/命令行工具并完成登录授权。

| 依赖项 | 要求 | 说明 |
|---|---|---|
| **💻 操作系统** | macOS 14 (Sonoma) 及以上 · Apple Silicon (`arm64`) | 暂不支持 Intel Mac 或 Windows/Linux |
| **🐳 Orca（项目模式必需）** | 提前安装本机 **Orca** 应用 | 默认路径 `/Applications/Orca.app/Contents/Resources/bin/orca`；负责项目工作区匹配、多会话隔离与协同改稿 |
| **🤖 AI Agent（至少安装其一）** | 提前安装并登录以下任意一种软件/CLI：<br>• **Antigravity**（`agy`）<br>• **Codex**（`codex`）<br>• **WorkBuddy / 腾讯 CodeBuddy**（`codebuddy`） | Margin 不内置大模型，也不捆绑第三方代理代码，仅在本机按需调用你已安装的助手；界面中的 **WorkBuddy** 实际调用 `codebuddy` |
| **🛠️ 本地构建依赖（从源码编译时）** | Node.js + Xcode Command Line Tools (`swiftc`) | 仅从源码编译 `.app` 或运行离线测试时需要 |

> 如果仅需离线阅读 Markdown、查看公式、手动添加批注、浏览关联笔记或导出 PDF，不安装 AI Agent 也可本地使用；但启用对话提问、统一处理批注、术语「AI 提取 / AI 简释」及智能配图前，需确保 **Orca** 与至少一种 **AI Agent** 已就绪。

---

## 核心特性

| 模块 | 能力亮点 |
|---|---|
| 📑 **多标签阅读与源码同步** | 同窗口多标签打开、拖入多份文稿；预览与源码一键切换，连续输入自动防抖保存，支持浅色 / 米色 / 深色 / 跟随系统主题 |
| ✍️ **就地批注与无损改稿** | 划选文字、标题或悬停段落/图片一键批注；批量提交协同改文，绿标呈现新改动，支持逐条确认或单处撤回、跨段/标题批注自动消项与一键标记「已解决」，与手动编辑互不覆盖 |
| 💡 **术语与公式速查** | 自动识别术语表、定义句与括号缩写；支持 AI 提取与浮窗「AI 简释」（简洁直白、优先一般语义、少公式去推导），支持浮窗内联编辑 |
| 🤖 **基于 Orca 的并发多会话** | 等待助手回复时可继续读文、批注、切会话或预排队下一条追问；切换 Antigravity / Codex / WorkBuddy 时各自保留独立原生会话 |
| 🖼️ **图片局部批注与智能配图** | 点开原图默认支持 `⌘C` 复制图片，按 **`C`** 切换框选模式对图片局部区域添加批注（自动生成红框标注图供 AI 精准局部修改，其余保持不变）；支持批注/聊天附图与直接生成 PNG / SVG 配图 |
| 🔗 **关联笔记、标签重命名与 `/` 技能** | 单击本地 Markdown 链接跳转并支持标题/行号定位；内置正向/反向引用面板；支持标签内直接重命名并自动更新跨文档链接；在聊天框输入 **`/`** 快速引用本机已安装技能 |
| 🔄 **外部改动迁移与 PDF 导出** | 检测外部编辑器改动并一键重载迁移批注，冲突保留本机备份；内置 A4 排版 PDF 导出，完整保留公式、配图与术语表 |

---

## 常用快捷键

| 快捷键 | 功能 | 快捷键 | 功能 |
|---|---|---|---|
| `⌘T` / `⌘O` | 新标签打开文档（支持多选） | `⌘E` | 切换预览 / Markdown 源码 |
| `⌘[` / `⌘]` | 切换上一个 / 下一个标签 | `C`（划选 / 大图内） | 划选正文快速批注 / 原图内切换局部框选 |
| `⌘W` / `⇧⌘W` | 关闭当前标签 / 关闭整组窗口 | `⌘F` / `⌘G` | 文档内查找 / 查找下一个 |
| `⇧⌘N` | 在独立窗口打开文档（并排对照） | `⌘Y` | 切换常驻目录与术语速查栏 |
| `⌘N` | 在当前文档内新开独立聊天会话 | `⌘S` / `⇧⌘S` | 立即保存 / 导出副本 |
| `⇧⌘R` | 重命名当前文稿（联动更新反向链接） | `⌘P` | 导出 A4 排版 PDF |
| `⌘ + 点击` | 在系统浏览器打开网页或 DOI 链接 | `/`（聊天框内） | 搜索并引用本机已安装的技能 |

---

## 功能详解

### 🗂️ 在同一窗口切换文档与标签重命名
- 点击窗口顶部的 **＋** 或按 **⌘T** / **⌘O**（可多选），也可直接把多个 Markdown 拖入同一窗口。每份文件保留独立的阅读位置、批注、草稿输入与助手会话。
- 点击顶部文件名查看最近 30 条路径，点文件夹图标在访达中定位；同名文档自动标注父目录。重复打开同一路径会回到已有标签。
- **在标签上重命名**：单击当前标签名、右键点击任意 Markdown 标签，或按 **⇧⌘R** 即可原地重命名（自动保留扩展名，以及批注、聊天、附件、阅读位置和撤销记录）。Margin 会自动扫描本机 Git 工作树（或项目外当前文件夹），备份引用文稿后自动更新指向该文件的 Markdown 链接（保留标题与 `#L25-L28` 等锚点）。

### 🧩 在对话里引用技能（`/`）
- 在聊天输入框中键入 **`/`** 或点击 **`/ 技能`**，搜索本机 `~/.agents/skills`、Codex、Antigravity、Gemini、CodeBuddy、Claude 用户目录、Orca 内置目录及 Codex 插件缓存中的技能说明。
- 支持键盘上下键与回车/Tab 多选（选中时不会立即发送）。所选技能随消息与会话草稿保存，在无聊天文件/图片附带时也会随「统一处理」一并提交。

### 📎 聊天附件和直接改稿
- 点击发送键旁的回形针，或把文件拖到聊天输入框；在访达中复制文件后也可按 **⌘V**。把 Markdown 拖到正文区仍会打开文档。点击历史消息里文件旁的 **＋**，可在新消息中再次附上。
- 支持 PDF、Word、Markdown、PowerPoint、Keynote、Excel、Pages、Numbers、OpenDocument、TXT、CSV、JSON、LaTeX、BibTeX、EPUB 等格式。每条消息最多 8 个文件，每个最多 64 MB，文件合计最多 96 MB（图片另计）。
- 可以直接在聊天中说“按附件的方法重写第二段”，改动会写回当前 Markdown 并标为绿色，点回复下方的 **查看改动** 可定位和撤回；只想讨论时可写“只回答，不要修改”。
- 附件按文档保存本机快照。Orca 项目助手和独立 Codex 使用本轮临时副本，其他独立助手接收本机提取的文字（PDFKit / macOS 元数据导入器），受 180 KB 输入上限约束。

### 🔗 关联笔记、侧栏与参考截图
- 单击本地 Markdown 链接在同一窗口打开笔记，支持相对路径、标题锚点和 `#L56-L78` 行号定位。工具栏和文末的 **关联笔记** 列出正向引用、反向引用、互相引用与相关建议，支持搜索并一键复制 Markdown 引用链接。
- 左右拖动分隔线调整侧栏宽度，双击恢复默认。聊天框、文字批注与图片框选区域均支持粘贴或拖入参考图（每条最多 8 张，本轮合计最多 48 MB）。
- 项目任务中断时保留工作稿。重新打开原文后点 **检查工作稿 → 核对并写回**，只核对原请求，不重新发送。

### ⚡ 等待回复时继续操作
- 等待助手响应期间，仍可切换历史会话、调整模型与推理档位、修改文档约定、继续添加批注或编辑源码（新配置从下次提交生效）。
- 按 **⌘N** 在同一文档里另开并行会话，点时钟按钮查看进行中的任务与新结果；停止等待仅作用于当前会话。
- 同一会话中按回车或点“排队”可预提交一条追问（点气泡“取消”取回），上一轮成功且正文未变时自动发送。
- 同一文档一次处理一批批注，期间可继续新增批注；手动修改与助手改文互不重叠时自动合并，冲突时保留手动编辑与原批注。

### 🧠 模型与推理强度
- 点击对话框下方助手名可在 **Antigravity**、**Codex**、**WorkBuddy（CodeBuddy）** 间切换。模型和推理档位按当前 Orca 工作区动态查询，离线时回退至 `src/provider-models.json` 参考列表。
- 设置随当前文档会话保存，不修改系统或供应商默认值；切换模型/档位后的首次发送会在同一项目中新建对应会话，切回原配置可继续原会话。

### 📝 阅读、批注与差异审阅
- 支持折叠 YAML Frontmatter、默认折叠“附录 / Appendix / Appendices”章节（可在 `Aa` 切换）、单击直接打开网页与 DOI 链接、脚注双向跳转、常用 Callout 提示框，以及 `$...$`、`$$...$$`、`\(...\)`、`\[...\]`、`equation`、`align` 等数学环境。
- 连续编辑源码停顿约 0.23 秒自动写回，持续输入约每秒保存；切换窗口、提交批注或退出前自动完成落盘。
- 批注默认全选，取消勾选会记住到下一轮。“统一处理”直接写回当前文稿并以绿标标示新改动，可在“改动”页定位、逐条确认或单独撤回。针对标题批注与跨段补写提供整节与容错回执匹配，并在队列与批注卡片上提供一键 **`✓` 已解决** 按钮。绿标仅存本机，不污染原始 Markdown。

### 💡 术语速查与 PDF 导出
- 点击虚线术语或含已知符号的公式即可在浮窗查看释义（多符号公式支持浮窗内切换），支持**跳到定义处、忽略此词、直接编辑释义、点击「AI 简释」生成简短通俗解读**，或点「追问助手」。
- 默认仅在本机识别术语表、明确定义句与括号缩写；划选正文或源码后点“查词”可手写或用 AI 生成释义并收录。
- 左栏 **「AI 提取」** 会结合全文为术语、前置概念和符号生成简洁直白的释义——**优先说明一般语义下怎么理解，尽量少用公式与推导**，仅在本文用法特殊或为自定义记号时简短补充。所有收录、忽略与 AI 缓存均保存在本机草稿，不写入 Markdown 或 PDF。
- **保存 → 导出 PDF…**（或 **⌘P**）导出 A4 排版 PDF，保留配图、公式与完整术语表，不含聊天、批注与绿标。

### 🔄 外部修改与冲突保护
- 应用按规范化的本地路径关联审阅记录。外部编辑器修改文件后，顶部提示“重新加载并迁移批注”；关闭期间的修改在下次打开时一并同步。
- 不同位置的改动可自动合并；同一位置冲突时由你选择保留哪一份，另一份自动存入本机备份。

### 🐳 基于 Orca 审稿、项目匹配与配图
- 批量处理时，Margin 将包含未保存编辑的完整 Markdown 写入文稿同目录临时工作稿（保留相对路径），由 Orca 助手直接修改；Margin 校验本地改动与配图可读性后备份并写回原稿，正文与审阅状态都已保存后清理工作稿。
- **图片局部批注与原图复制**：点击正文中的图片打开大图查看器，默认支持缩放预览与 **`⌘C` / 按钮直接复制原图**；按下 **`C`**（或点「框选批注」）进入框选模式，拖拽圈出任意局部区域即可输入修改或批注说明。批量提交时，Margin 自动生成带编号红框的临时参考图连同坐标一并交给 Orca 助手，明确约束仅修改框选区域、其余部分保持不变（任务结束后自动清理参考图）。
- 在批注中写明需要绘图（如“画一张曲线图”或“用图解释这个概念”）时，Margin 会请求助手利用项目可用的绘图工具生成 PNG 或 SVG 存入 `figures/` 目录并以相对路径插入。PNG / SVG 按原始字节加载，单张上限 32 MB。
- 点击侧栏顶部项目名可核对目录、分支与 Orca 工作区（支持 Git worktree 与成员仓库匹配）；项目外普通文件与内置示例支持独立会话。

### 💾 本地数据与安全边界
- 默认仅发送本轮任务与必要上下文；Orca 模式下 120 KB 上限仅计本轮要求与摘录（正文以完整文件提供），独立会话文本上限 180 KB，超限提示且不静默截断。
- 草稿、会话关联与原稿备份保存在本机 `~/Library/Application Support/Margin/` 下的 `Drafts`、`Sessions`、`Backups`、`Attachments` 与 `Recoveries`（未加密）。支持 UTF-8 文本，Markdown 最大 4 MB。本地临时签名，未经 Apple 公证。

---

## 构建与测试

> 环境要求：macOS 14+ (Apple Silicon)、Node.js、Swift 编译器（`swiftc`）。`src/vendor/` 已内置离线打包的 `markdown-it`、`KaTeX`、WOFF2 字体、`jsdiff` 及原始许可。

### 1. 构建 macOS 应用（输出至 `.build/Margin.app`）

```sh
./build.sh
```

### 2. 构建独立离线网页演示（输出至 `Margin.html`，完整功能请使用 macOS 应用）

```sh
node src/build.js
```

### 3. 运行全量离线测试套件

以下测试不发起真实模型请求（测试目录仅用于合成文件读写，请勿指向真实文稿目录）：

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

> `tests/live.js` 与 `tests/live-chat.js` 另需真实模型调用。

---

## 软件许可与第三方声明

- **Margin 项目许可**：© 2026 Matthew-ymz。Margin 自有源码与资源采用 **[PolyForm Strict License 1.0.0](LICENSE)**（[官方英文原文](https://polyformproject.org/licenses/strict/1.0.0)），属于**源码可见（Source-Available）**许可，非 OSI 认证的开源许可证。
  - ✅ 允许个人非商业使用，以及教育机构、公共研究机构等条款列明机构的非商业使用；
  - ❌ 未经作者另行书面授权，禁止商业使用；
  - ❌ 本许可不授予修改软件、制作衍生作品或再分发软件的权利。
  - 构建出的 `Margin.app/Contents/Resources/` 目录中同步附带 `LICENSE.txt`。
- **第三方组件与字体许可**：`src/vendor/` 内的 `markdown-it`（MIT）、`KaTeX`（MIT）、`KaTeX Fonts`（SIL OFL 1.1）与 `jsdiff`（BSD-3-Clause）均保留其原始许可与版权声明，详见 [`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md)。
- **第三方商标免责**：Margin 为独立开发的本地客户端，仅在本机按需调用外部命令行工具，不捆绑或分发任何第三方助手代码；文中提及的 Orca、Antigravity、Codex、WorkBuddy、CodeBuddy、Apple、macOS 等名称与商标归各自权利人所有。
