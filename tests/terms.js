const docBody=String.raw`# 从矩阵看线性系统

## 术语与符号

| 术语 | 记号与含义 |
|---|---|
| 转移矩阵 | $\mathbf M_t=\exp(-t\mathbf A)$ 记录单位脉冲的传播，交换两个索引后 $M_{ij}=M_{ji}$。 |
| 奇异值分解（SVD） | 把线性映射拆成正交基上的独立缩放，便于分析各方向增益。 |
| 特征值与特征向量 | $\lambda(t)$ 刻画各模态随时间的衰减快慢。 |
| 阻尼比 | $\gamma$ 是系统阻尼和临界阻尼的比值。 |
| 集合补集 | $\bar S=U\setminus S$ 是集合外元素。 |
| 分叉量 | $\xi,\psi$ 与 $\Xi,\Psi$ 有别。 |

## 响应

转移矩阵把每个输入脉冲传到所有状态。特征值给出各个模态的衰减权重。

**SVD** 比较两组方向的关系。

涨落幅度是指读数偏离平均值的典型大小。这里也会讨论互信息。

在这段话中再次提到涨落幅度。我们采用主成分分析（PCA）寻找变化最大的方向。

PCA 使用主成分分析。**普通加粗** 仅用于强调。FOOBAR 与 FOOBAR 不是定义。

当 $\gamma$ 增大时，观察 $\mathbf{M}_{t}$ 和 $\bar{S}$ 的变化。

$$
\gamma \mathbf M_t + \bar S + \xi + \Xi
$$

## 附表

| 符号 | 含义 |
|---|---|
| $\Delta$ | 差异量。 |

对照 $\Delta$ 和 $\Gamma$。

## 参考文献

特征值。
`+'\n\n```txt\n转移矩阵\n```'
const check=(v,msg)=>{if(!v)throw Error(msg)}
if(desktop)nativeReceive(sample)
useTheme('light')
setDocument(startDocument('线性系统示例.md',docBody))
const word=k=>article.querySelector('[data-term="'+k+'"]')
const formula=s=>[...article.querySelectorAll('p .formula')].find(x=>texOf(x)===s)
check(!$('.glossFold').open&&word('转移矩阵')&&word('svd')&&word('特征值'),'fold aliases')
check(word('涨落幅度')&&!word('互信息')&&!$('pre .termWord')&&!$('table .termWord'),'strict definitions')
check(!word('foobar')&&!word('普通加粗')&&!word('对照')&&word('pca')&&word('主成分分析')&&!word('我们采用主成分分析'),'acronym trimming')
check($$('[data-term="涨落幅度"]').length===1&&word('涨落幅度').parentElement.textContent.startsWith('在这段话'),'definition underlined')
check(word('转移矩阵').firstChild._source===docBody.lastIndexOf('转移矩阵把'),'offset after term')
const r=new Range()
r.setStart(word('转移矩阵').firstChild,0)
r.setEnd(word('特征值').firstChild,3)
const hit=captureSelection(r)
check(hit.quote==='转移矩阵把每个输入脉冲传到所有状态。特征值','annotation anchor across tooltip')
const raw=doc.raw
toggleTerms();check(!$('.glossFold')&&!$('.termWord')&&!$('.termFormula'),'reveal glossary when disabled')
toggleTerms();check(doc.raw===raw,'overlay only')
openSearch();term.value='交换两个索引';term.dispatchEvent(new Event('input'))
check($('.glossFold').open,'search shows folded definition')
closeSearch();$('.glossFold').open=false;paper.scrollTop=0
toggleTOC(true,false)
$('#tocTerms').click()
check($('#contents').hidden&&!$('#termPane').hidden&&$$('.termRow').length>8,'index')
$('#termFilter').value='γ';$('#termFilter').dispatchEvent(new Event('input'))
check($$('.termRow').length===1,'Greek symbol query')
$('#termFilter').value='';$('#termFilter').dispatchEvent(new Event('input'))
const heat=()=>word('转移矩阵')
await new Promise(r=>setTimeout(r,220))
heat().dispatchEvent(new PointerEvent('pointerover',{bubbles:true}))
await new Promise(r=>setTimeout(r,350))
check(tip.hidden,'unexpected hover')
heat().click()
check(!tip.hidden&&tip.querySelector('.katex')&&tip.textContent.includes('单位脉冲'),'click & math')
check(tip.getBoundingClientRect().top>=heat().getBoundingClientRect().bottom,'placement')
$('#termJump').click()
check($('.glossFold').open&&tip.hidden,'jump to folded definition')
$('.glossFold').open=false
const g=formula('\\gamma'),h=formula('\\mathbf{M}_{t}'),j=formula('\\bar{S}')
check(g._entries?.length===1&&h._entries?.length===1&&j._entries?.length===1,'inline symbols')
check(formula('\\Delta')._entries?.length&&!formula('\\Gamma')._entries,'case sensitivity')
$('.formula.display').click()
check($$('[data-symbol]').length===5,'formula choices '+$$('[data-symbol]').length)
$('[data-symbol="4"]').click()
check(termCard.entry.id===symbolKey('\\Xi'),'Xi distinct from xi')
$('#termClose').click()
heat().click();$('#ignoreTerm').click()
check(!heat()&&termBook.ignored.length===1,'ignore')
const saved=JSON.parse(serialize())
check(saved.doc.raw===docBody&&!JSON.stringify(saved.doc).includes('termBook'),'clean export')
setDocument(startDocument('线性系统示例.md',docBody),saved)
check(!heat()&&termTab,'saved tab and ignored terms')
$('#showIgnored').click();$('.termRow').click()
check(heat()&&!termBook.ignored.length,'restore')
const n=word('涨落幅度')
const range=new Range();range.selectNodeContents(n)
getSelection().removeAllRanges();getSelection().addRange(range)
seeSelection();$('#lookupWord').click()
check($('#keepTerm')&&tip.textContent.includes('偏离'),'selected definition')
$('#keepTerm').click()
check(termBook.manual.length===1,'collection')
draft='草稿';renderPanel()
heat().click();$('#askTerm').click()
check(draft==='草稿'&&ref.includes('转移矩阵')&&doc.chat.length===0&&!mac.jobs.size,'ask should never auto-send')
ref='';draft='';renderPanel()
const longtex='前面的文字。'.repeat(60)+'保留公式 $\\frac{1}{2}$。'
showTermCard([{...definitions.get('转移矩阵'),explanation:longtex}],heat())
check(tip.querySelector('.katex')&&!tip.textContent.includes('…'),'full definition')
clearTip()
check(doc.raw===raw,'raw invariant')
paper.scrollTop=0
await new Promise(r=>setTimeout(r,250))
heat().click()
$('#toast').hidden=true
return [definitions.size,$$('.termWord').length,$$('.termFormula').length,tip.textContent.slice(0,35)]
