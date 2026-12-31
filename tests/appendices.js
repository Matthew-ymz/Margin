if(desktop)nativeReceive(sample)
const checks=[]
function check(v,s){if(!v)throw Error(s);checks.push(s)}
// NativeChecks runs an offscreen WebView with animation frames suspended.
const wait=async()=>{await new Promise(r=>setTimeout(r,45));if(document.hidden){markers();trackChapter()}}
const sections=()=>[...article.querySelectorAll('.appendixFold')]
const heading=i=>sections()[i].querySelector('summary')
const visible=el=>!!el?.getClientRects().length
const contents=s=>[...$('#contents').children].find(b=>b.textContent===s)
const raw=`# 示范文稿

## 研究结果

正文的[资料来源](https://example.org/source)和[跳转](#方法细节)。正文的光通量。

## 附录中的数据如何采集

这是正文。

> ## 附录 A
> 引用中的标题。

\`\`\`md
## 附录
\`\`\`

## 附录 A　补充材料

附录一处记录。[^a]

### 方法细节

甲表特征和检验结果。$x=1$。

### 术语表

| 名称 | 含义 |
| --- | --- |
| 光通量 | 光源的可见辐射功率。 |
| 亮度 | 给定方向的光强。 |

## Appendix B: Details

独立表项。

## 参考文献

后续正文仍在。

[^a]: 唐氏注解。`
const input=startDocument('折叠测试.md',raw)
const quote='甲表特征'
input.notes.push({id:1,quote,body:'检查',start:raw.indexOf(quote)});input.next=2
applyAppendixDefault(true)
setDocument(input)
toggleTOC(true,false)
await wait()
const mark=()=>$('article mark[data-id="1"]')
check(sections().length===2&&sections().every(d=>!d.open),'default closed')
check(!visible(mark())&&visible(heading(0))&&visible(heading(1))&&!$('.marker[data-id="1"]'),'collapsed annotations')
check(visible($('article .footnotes'))&&visible($$('article h2').at(-1))&&visible($('article blockquote h2')),'section boundaries')
check(contents('方法细节').hidden&&contents('附录 A　补充材料').getAttribute('aria-expanded')==='false','outline folded')
heading(0).click();await wait()
check(visible(mark())&&sections()[0].open&&!sections()[1].open&&!contents('方法细节').hidden&&$('.marker[data-id="1"]'),'open one with markers')
renderSource();await wait()
check(sections()[0].open&&!sections()[1].open,'rerender keeps open section')
heading(0).click();await wait()
check(!visible(mark()),'collapse')
openSearch();term.value='甲表特征';term.dispatchEvent(new Event('input'));await wait()
check(searchItems.length===1&&visible(mark())&&sections()[0].open,'search opens hidden match')
closeSearch()
contents('附录 A　补充材料').click();await wait()
check(!sections()[0].open&&contents('方法细节').hidden,'outline close')
contents('附录 A　补充材料').click();await wait()
check(sections()[0].open&&!contents('方法细节').hidden,'outline open')
heading(0).click();await wait()
jump(1);await wait()
check(visible(mark()),'comment jump')
heading(0).click();await wait()
$('article [data-fragment]').click();await wait()
check(visible(mark()),'anchor jump')
heading(0).click();await wait()
$('article .footLine .footJump').click();await wait()
check(visible(mark()),'footnote return')
heading(0).click();await wait()
jumpTerm(definitions.get('光通量'));await wait()
check(sections()[0].open&&$('.glossFold').open&&visible($('.glossFold td')),'term in folded glossary')
heading(0).click();await wait()
if(desktop){
 goToNoteFragment('L'+(raw.slice(0,raw.indexOf('独立表项')).split('\n').length));await wait()
 check(sections()[1].open&&!sections()[0].open,'line link opens only target')
 heading(1).click();await wait()
 const result=await preparePDF()
 const copy=new DOMParser().parseFromString(result.html,'text/html').querySelector('#printRoot article')
 check(copy.textContent.includes(quote)&&copy.textContent.includes('独立表项')&&!copy.querySelector('.appendixFold'),'full print surface')
}
changeView(true)
check(sourceBox.value===raw&&!contents('方法细节').hidden,'full editable source')
const cursor=raw.indexOf(quote)
sourceBox.setSelectionRange(cursor,cursor)
sourceBox.scrollTop=center(spanRect(sourceLine(),cursor))-sourceBox.clientHeight/2
changeView(false);await wait()
check(visible(mark())&&doc.raw===raw,'source return reveals target')
setDocument(startDocument('下一份.md',raw));await wait()
check(sections().every(d=>!d.open),'new document resets open state')
alignReader({offset:cursor,y:tfocus()});await wait()
check(!sections()[0].open,'restore position keeps default collapsed')
readingMenu()
check($('#pop [data-f=appendices]')?.getAttribute('aria-checked')==='true','setting defaults on')
$('#pop [data-f=appendices]').click();await wait()
check(sections().every(d=>d.open)&&(!desktop||(await bridge('reading')).collapseAppendices===false),'preference off')
const nested='# Appendices\n\n## 附录A\n\n第一项。\n\n## 附录二：实验\n\n第二项。\n\n# References\n\n尾部。'
setDocument(startDocument('nested.md',nested))
check(sections().length===3&&sections().every(d=>d.open),'nested sections respect preference')
readingMenu();$('#pop [data-f=appendices]').click();await wait()
check(sections().every(d=>!d.open)&&(!desktop||(await bridge('reading')).collapseAppendices===true),'global preference restored')
const deep=sections()[2].querySelector('p')
revealTarget(deep);await wait()
check(visible(deep)&&!sections()[1].open&&visible($$('article h1').at(-1)),'nested ancestors only')
check(doc.raw===nested&&validate(doc),'unmodified markdown')
setDocument(startDocument('附录示例.md',raw));await wait()
return checks.join(', ')
