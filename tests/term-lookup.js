// Offline integration: TestAssistant.swift only. Exercise the real buttons
// from a non-first occurrence and a card that closes while waiting.
nativeReceive(sample)
while(mac.lookup)await new Promise(r=>setTimeout(r,25))
const check=(ok,name)=>{if(!ok)throw Error(name)}
check(activeProject()?.selector==='fixture','fixture required')
const raw='# 示例\n\n**观测时间**很短，观测时间可变。比较两次观测时间。调整观测时间。\n\n## 观测时间\n\n|编号|时间|\n|--|--|\n|A|观测时间|\n\n[观测时间](https://example.org/time) 和 `观测时间`。\n\n第二页。\n\n'+
  '不要传输的其它文字'.repeat(7800)
setDocument(startDocument('不应发送文件名.md',raw))
const pos=raw.indexOf('两次观测时间')+2,word='观测时间'
const box={left:170,right:216,top:180,bottom:210}
const select=(at=pos)=>lookupSelection({quote:word,start:at},box)
const hits=()=>[...article.querySelectorAll('.savedTerm[data-term="观测时间"]')]
const mark=()=>hits().find(e=>e.firstChild._source===pos)
select()
check(termCard.entry.queryStart===pos&&definitionExcerpt(termCard.entry)==='比较两次观测时间。','exact sentence')
const prompt=definitionPrompt(termCard.entry)
check(!prompt.includes('第二页')&&!prompt.includes('其它文字')&&!prompt.includes(doc.name)&&!prompt.includes('https:')&&prompt.length<=430,'short prompt')
const first=extractTerms(termCard.entry)
clearTip();await first
check(tip.hidden&&definitionPreviews.size===1,'late reply cached without reopening')
select(raw.indexOf(word));check(!termCard.entry.explanation,'different sentence isolated')
select()
check(!termJob&&termCard.entry.unsaved&&tip.textContent.includes('时间区间'),'preview from cache')
const old=who;who=1
select();check(!termCard.entry.explanation,'provider isolation')
who=old
select();check(!!$('#keepTerm'),'preview restored')
$('#keepTerm').click()
check(termBook.manual.length===1&&termBook.manual[0].start===pos&&termBook.manual[0].anchor===word,'original occurrence persisted')
check(hits().length===6&&!!mark()&&!!$('h2 .savedTerm')&&!!$('td .savedTerm')&&!$('a .savedTerm')&&!$('code .savedTerm'),'repeat, title, table, web, code')
for(const el of hits()){
 check(getComputedStyle(el).textDecorationStyle==='dotted','marker style')
 el.click()
 check(!tip.hidden&&termCard.entry.weight===6&&tip.textContent.includes('时间区间')&&!termJob,'local reopen at '+el.firstChild._source)
 clearTip()
}
const r=new Range()
r.selectNodeContents(mark())
check(captureSelection(r).start===pos&&captureSelection(r).quote===word,'selection after underline')
const saved=JSON.parse(serialize())
check(saved.doc.raw===raw&&saved.termBook.lookupThread&&!saved.termBook.thread,'independent lookup session')
setDocument(saved.doc,saved)
check(!definitionPreviews.size&&hits().length===6&&definitions.get(word).start===pos,'reload and ephemeral cache')
mark().click();$('#termJump').click()
check(tip.hidden&&mark().getAnimations().length>0,'locate selected occurrence')
mark().click();$('#ignoreTerm').click()
check(hits().length===0,'ignore hides every occurrence')
ignoreTerm(definitions.get(word),false)
check(hits().length===6,'restore every occurrence')
toggleTerms();check(!hits().length,'global opt-out')
toggleTerms();check(hits().length===6,'global opt-in')
mark().click();$('#dropTerm').click()
check(!hits().length&&!termBook.manual.length&&doc.raw===raw,'removal leaves manuscript intact')
mac.isolated=true
select();await extractTerms(termCard.entry)
check(termCard.entry.unsaved&&tip.textContent.includes('时间区间'),'isolated short prompt even if manuscript exceeds normal text input limit')
const modified=startDocument('新文档.md','观测时间。\n\nLobes 和 Lobes。')
setDocument(modified);select(0)
check(!termCard.entry.explanation&&!definitionPreviews.size,'no document leak')
const partial=doc.raw.lastIndexOf('Lobes')
lookupSelection({quote:'Lobe',start:partial},box)
$('#customMeaning').value='自选片段';$('#keepTerm').click()
const words=$$('article .savedTerm')
check(words.length===1&&words[0].firstChild._source===partial,'only explicitly selected partial word')
return 'Repeated same-paragraph definitions, exact clicked position, table, heading, original offsets, local preview, cache boundaries, large isolated draft OK'
