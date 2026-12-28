const checks=[]
function check(test,name){if(!test)throw Error(name);checks.push(name)}
const raw=String.raw`---
title: 阅读样稿
tags: [signal, diffusion]
---

# 扩散如何改变信号？

两个节点接收到不同的输入，节点差异以 \(\Delta=e^{-2t}\) 衰减。用 $\bar{J}$ 表示目标集合的补集。[^n]

> [!NOTE] 如何读这条曲线
> 关注曲线在原点的切线，再看它如何弯曲。

## 两种模态

\[
Z(2t)= 1+e^{-4t}
\]

\begin{align}
\Phi(A,J) &= I(\boldsymbol{x}_A;\boldsymbol y_J\mid\boldsymbol y_{\bar J}) \\
 R&=\frac{1}{2}\sum_i x_i
\end{align}

\begin{equation}
\bar\Phi=\int_0^\infty w(t)\Phi_t\,dt.
\end{equation}

参考 [示例 DOI](https://doi.org/10.1000/example)、10.1000/abc 和 https://example.org/notes。

## 传播尺度

第二次出现节点差异，和**加粗**的文字。

> [!TIP]
> 独立提示。

| 符号 | 含义 |
|---|---|
| \(\left|x\right|\) | 绝对值 |

~~~tex
\begin{equation}x\end{equation}
~~~

[^n]: 这里保留一个**脚注**，有公式 \(x^2\)。
`
setDocument(startDocument('阅读样稿.md',raw))
await document.fonts.ready;fitMath()
check($$('article h1').length===1&&$('article .metadataBox')?.textContent.includes('tags:'),'frontmatter')
check($$('.callout').length===2&&$('.callout').dataset.title==='如何读这条曲线','callouts')
check($$('.footLine').length===1&&$('.footLine strong')?.textContent==='脚注'&&$$('button.footJump').length===2,'footnote')
check($$('.formula.display').length===3&&$$('.katex-error').length===0&&$$('article pre code').length===1&&$('td .katex'),'math & code')
check($$('a[href]').length===3&&$$('a[href]').every(a=>a.href.startsWith('https://')),'web and DOI links')
check(md.render('[拒绝](javascript:alert(1))').indexOf('href=')<0,'unsafe scheme')
check(getComputedStyle($('.addHere')).opacity==='0','hover only')
toggleTOC(true,false)
check($$('[data-heading]').length===3,'outline')
$('[data-heading="2"]').click()
check(!tocBox.hidden,'toc stays')
paper.scrollTop=0
openSearch()
function find(q){term.value=q;term.dispatchEvent(new Event('input'))}
find('节点差异')
check(searchItems.length===2,'preview search')
moveHit(1);check(foundIndex===1,'next hit')
moveHit(-1);check(foundIndex===0,'prior hit')
find('和加粗的文字');check(searchItems.length===1,'mixed marks')
find('\\Delta');check(searchItems.length>=1,'tex search')
find('节点差异')
changeView(true);check(searchItems.length===2,'source search')
moveHit(1);check(sourceBox.value.slice(sourceBox.selectionStart,sourceBox.selectionEnd)==='节点差异','source match selected')
changeView(false);closeSearch()
useTheme('dark');check(getComputedStyle(paper).backgroundColor==='rgb(25, 30, 38)','dark theme')
useTheme('paper');check(getComputedStyle(paper).backgroundColor==='rgb(250, 245, 232)','paper theme')
useTheme('light')
readingLock=null;paper.scrollTop=0;trackChapter()
$('#toast').hidden=true
return checks
