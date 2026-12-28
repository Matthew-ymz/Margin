const docBody=String.raw`# 从扩散看网络

## 术语与符号

| 术语 | 记号与含义 |
|---|---|
| 对称热核 | $\mathbf K_t=\exp(-t\mathbf H)$ 记录单位脉冲的传播，交换两个节点后 $K_{ij}=K_{ji}$。 |
| 双侧有效信息分解（BiEID） | 把输入和输出分别拆分，再考察各对分组的信息。 |
| 配分函数与热迹 | $Z(2t)$ 等于热核的迹。 |
| 信噪比 | $\gamma$ 是信号功率和噪声功率的比值。 |
| 节点补集 | $\bar J=V\setminus J$ 是组外节点。 |
| 分叉量 | $\xi,\psi$ 与 $\Xi,\Psi$ 有别。 |

## 响应

对称热核把每个输入脉冲传到所有节点。配分函数给出所有模态的权重之和。

**BiEID** 比较两组信号的关系。

涨落幅度是指读数偏离平均值的典型大小。这里也会讨论互信息。

在这段话中再次提到涨落幅度。我们采用主成分分析（PCA）寻找变化最大的方向。

PCA 使用主成分分析。**普通加粗** 仅用于强调。FOOBAR 与 FOOBAR 不是定义。

当 $\gamma$ 增大时，观察 $\mathbf{K}_{t}$ 和 $\bar{J}$ 的变化。

$$
\gamma \mathbf K_t + \bar J + \xi + \Xi
$$

## 附表

| 符号 | 含义 |
|---|---|
| $\Delta$ | 差异量。 |

对照 $\Delta$ 和 $\Gamma$。

## 参考文献

配分函数。
`+'\n\n```txt\n对称热核\n```'
const check=(v,msg)=>{if(!v)throw Error(msg)}
if(desktop)nativeReceive(sample)
useTheme('light')
setDocument(startDocument('扩散与信息.md',docBody))
const word=k=>article.querySelector('[data-term="'+k+'"]')
const formula=s=>[...article.querySelectorAll('p .formula')].find(x=>texOf(x)===s)
check(!$('.glossFold').open&&word('对称热核')&&word('bieid')&&word('配分函数'),'fold aliases')
check(word('涨落幅度')&&!word('互信息')&&!$('pre .termWord')&&!$('table .termWord'),'strict definitions')
check(!word('foobar')&&!word('普通加粗')&&!word('对照')&&word('pca')&&word('主成分分析')&&!word('我们采用主成分分析'),'acronym trimming')
check($$('[data-term="涨落幅度"]').length===1&&word('涨落幅度').parentElement.textContent.startsWith('在这段话'),'definition underlined')
check(word('对称热核').firstChild._source===docBody.lastIndexOf('对称热核把'),'offset after term')
const r=new Range()
r.setStart(word('对称热核').firstChild,0)
r.setEnd(word('配分函数').firstChild,4)
const hit=captureSelection(r)
check(hit.quote==='对称热核把每个输入脉冲传到所有节点。配分函数','annotation anchor across tooltip')
const raw=doc.raw
toggleTerms();check(!$('.glossFold')&&!$('.termWord')&&!$('.termFormula'),'reveal glossary when disabled')
toggleTerms();check(doc.raw===raw,'overlay only')
openSearch();term.value='交换两个节点';term.dispatchEvent(new Event('input'))
check($('.glossFold').open,'search shows folded definition')
closeSearch();$('.glossFold').open=false;paper.scrollTop=0
toggleTOC(true,false)
$('#tocTerms').click()
check($('#contents').hidden&&!$('#termPane').hidden&&$$('.termRow').length>8,'index')
$('#termFilter').value='γ';$('#termFilter').dispatchEvent(new Event('input'))
check($$('.termRow').length===1,'Greek symbol query')
$('#termFilter').value='';$('#termFilter').dispatchEvent(new Event('input'))
const heat=()=>word('对称热核')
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
const g=formula('\\gamma'),h=formula('\\mathbf{K}_{t}'),j=formula('\\bar{J}')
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
setDocument(startDocument('扩散与信息.md',docBody),saved)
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
check(draft==='草稿'&&ref.includes('对称热核')&&doc.chat.length===0&&!mac.jobs.size,'ask should never auto-send')
ref='';draft='';renderPanel()
const longtex='前面的文字。'.repeat(60)+'保留公式 $\\frac{1}{2}$。'
showTermCard([{...definitions.get('对称热核'),explanation:longtex}],heat())
check(tip.querySelector('.katex')&&!tip.textContent.includes('…'),'full definition')
clearTip()
check(doc.raw===raw,'raw invariant')
paper.scrollTop=0
await new Promise(r=>setTimeout(r,250))
heat().click()
$('#toast').hidden=true
return [definitions.size,$$('.termWord').length,$$('.termFormula').length,tip.textContent.slice(0,35)]
